import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../config.js';
import { getDb, normalizeRow, normalizeRows } from '../db/index.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  compareDocuments,
  generateDocumentAnswer,
  generateDocumentSummary,
} from '../services/gemini.js';
import { extractPdfText, saveDocumentChunks } from '../services/pdf.js';
import { getNowIso } from '../utils/timezone.js';

export const documentsRouter = Router();

if (!fs.existsSync(config.uploadDir)) {
  fs.mkdirSync(config.uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase() === '.pdf' ? '.pdf' : '.bin';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: config.maxPdfSizeBytes },
  fileFilter: (_req, file, cb) => {
    const isPdfExt = path.extname(file.originalname).toLowerCase() === '.pdf';
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/octet-stream';
    if (!isPdfExt || !isPdfMime) {
      cb(new AppError(400, 'Only PDF files (.pdf) are allowed.', 'INVALID_FILE_TYPE'));
      return;
    }
    cb(null, true);
  },
});

const askLimit = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'Too many document queries in a minute. Please wait a moment.',
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question.').max(2000),
});

const compareSchema = z.object({
  documentIds: z.array(z.string().trim().min(1)).min(2, 'Select at least 2 documents to compare.').max(4),
  question: z.string().trim().min(2).max(2000).optional().default('Compare these documents: key similarities, differences, notable facts, and takeaways.'),
});

// Compare 2-4 uploaded PDFs belonging to the current user
documentsRouter.post(
  '/compare',
  askLimit,
  asyncHandler(async (req, res) => {
    const parsed = compareSchema.parse(req.body);
    const db = getDb();
    const userId = req.user!.id;
    const placeholders = parsed.documentIds.map(() => '?').join(',');
    const docs = normalizeRows<{ id: string; original_name: string }>(
      db
        .prepare(`SELECT id, original_name FROM documents WHERE user_id = ? AND id IN (${placeholders})`)
        .all(userId, ...parsed.documentIds)
    );
    if (docs.length < 2) {
      throw new AppError(404, 'Could not find at least 2 matching documents in your library.', 'NOT_FOUND');
    }

    const result = await compareDocuments({ documents: docs, question: parsed.question });
    res.json({
      documents: docs,
      question: parsed.question,
      answer: result.answer,
      usedExcerptChars: result.usedExcerptChars,
    });
  })
);

documentsRouter.post(
  '/:id/summarize',
  askLimit,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const docId = String(req.params.id);
    const doc = normalizeRow<{ id: string; original_name: string }>(
      db
        .prepare('SELECT id, original_name FROM documents WHERE id = ? AND user_id = ?')
        .get(docId, req.user!.id)
    );
    if (!doc) {
      throw new AppError(404, 'Document not found.', 'NOT_FOUND');
    }
    const result = await generateDocumentSummary({
      documentId: doc.id,
      documentName: doc.original_name,
    });
    res.json({
      documentId: doc.id,
      documentName: doc.original_name,
      summary: result.summary,
      usedExcerptChars: result.usedExcerptChars,
    });
  })
);

documentsRouter.get('/', (req, res) => {
  const db = getDb();
  const documents = normalizeRows(
    db
      .prepare(
        'SELECT id, original_name, mime_type, size_bytes, page_count, text_length, created_at FROM documents WHERE user_id = ? ORDER BY created_at DESC'
      )
      .all(req.user!.id)
  );
  res.json({ documents });
});

documentsRouter.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const doc = normalizeRow<{
      id: string;
      original_name: string;
      mime_type: string;
      size_bytes: number;
      page_count: number;
      text_length: number;
      extracted_text: string;
      created_at: string;
    }>(
      db
        .prepare(
          'SELECT id, original_name, mime_type, size_bytes, page_count, text_length, extracted_text, created_at FROM documents WHERE id = ? AND user_id = ?'
        )
        .get(String(req.params.id), req.user!.id)
    );
    if (!doc) {
      throw new AppError(404, 'Document not found.', 'NOT_FOUND');
    }

    const preview = doc.extracted_text.slice(0, 6000);
    res.json({
      document: {
        id: doc.id,
        original_name: doc.original_name,
        mime_type: doc.mime_type,
        size_bytes: doc.size_bytes,
        page_count: doc.page_count,
        text_length: doc.text_length,
        created_at: doc.created_at,
        preview,
        truncated: doc.extracted_text.length > preview.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

documentsRouter.post(
  '/upload',
  upload.single('file'),
  asyncHandler(async (req, res) => {
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'Please attach a PDF file under the "file" field.', 'NO_FILE');
    }

    let extracted;
    try {
      extracted = await extractPdfText(file.path);
    } catch (err) {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      throw err;
    }

    const db = getDb();
    const userId = req.user!.id;
    const id = crypto.randomUUID();
    const now = getNowIso();
    const originalName = path.basename(file.originalname).slice(0, 200);

    db.prepare(
      `INSERT INTO documents (id, user_id, filename, original_name, mime_type, size_bytes, page_count, text_length, extracted_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      userId,
      file.filename,
      originalName,
      'application/pdf',
      file.size,
      extracted.pageCount,
      extracted.text.length,
      extracted.text,
      now
    );

    if (extracted.text.length > 0) {
      saveDocumentChunks(id, extracted.text);
    }

    const document = normalizeRow(
      db
        .prepare(
          'SELECT id, original_name, mime_type, size_bytes, page_count, text_length, created_at FROM documents WHERE id = ? AND user_id = ?'
        )
        .get(id, userId)
    );
    res.status(201).json({ document });
  })
);

documentsRouter.post(
  '/:id/ask',
  askLimit,
  asyncHandler(async (req, res) => {
    const parsed = askSchema.parse(req.body);
    const db = getDb();
    const docId = String(req.params.id);
    const doc = normalizeRow<{ id: string; original_name: string }>(
      db
        .prepare('SELECT id, original_name FROM documents WHERE id = ? AND user_id = ?')
        .get(docId, req.user!.id)
    );
    if (!doc) {
      throw new AppError(404, 'Document not found.', 'NOT_FOUND');
    }

    const result = await generateDocumentAnswer({
      documentId: doc.id,
      documentName: doc.original_name,
      question: parsed.question,
    });

    res.json({
      documentId: doc.id,
      documentName: doc.original_name,
      question: parsed.question,
      answer: result.answer,
      usedExcerptChars: result.usedExcerptChars,
    });
  })
);

documentsRouter.delete('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const docId = String(req.params.id);
    const doc = normalizeRow<{ id: string; filename: string }>(
      db.prepare('SELECT id, filename FROM documents WHERE id = ? AND user_id = ?').get(docId, req.user!.id)
    );
    if (!doc) {
      throw new AppError(404, 'Document not found.', 'NOT_FOUND');
    }

    const filePath = path.join(config.uploadDir, doc.filename);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    db.prepare('DELETE FROM documents WHERE id = ? AND user_id = ?').run(docId, req.user!.id);
    res.json({ deleted: true, id: docId });
  } catch (err) {
    next(err);
  }
});
