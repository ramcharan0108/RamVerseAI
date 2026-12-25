import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { getDb, normalizeRows } from '../db/index.js';
import { AppError } from '../middleware/errorHandler.js';

const require = createRequire(import.meta.url);
// Import internal parser module directly to avoid pdf-parse's index.js debug self-test
const pdfParse = require('pdf-parse/lib/pdf-parse.js') as (
  buffer: Buffer
) => Promise<{ numpages: number; text: string }>;

const CHUNK_SIZE = 1500;
const CHUNK_OVERLAP = 200;

export interface DocumentChunkRecord {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  char_start: number;
  char_end: number;
}

export function isValidPdfBuffer(buffer: Buffer): boolean {
  if (buffer.length < 5) return false;
  return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
}

export async function extractPdfText(filePath: string): Promise<{ pageCount: number; text: string }> {
  const buffer = await fs.promises.readFile(filePath);
  if (!isValidPdfBuffer(buffer)) {
    throw new AppError(400, 'The uploaded file is not a valid PDF document.', 'INVALID_PDF');
  }

  try {
    // Copy into a standalone Uint8Array so pdf.js reads the exact PDF bytes from offset 0
    const pdfBytes = new Uint8Array(buffer.byteLength);
    pdfBytes.set(buffer);
    const parsed = await pdfParse(pdfBytes as unknown as Buffer);
    const cleaned = (parsed.text || '')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return {
      pageCount: parsed.numpages || 0,
      text: cleaned,
    };
  } catch (err) {
    throw new AppError(
      422,
      `Failed to extract text from PDF: ${err instanceof Error ? err.message : 'Corrupted or encrypted PDF'}`,
      'PDF_PARSE_ERROR'
    );
  }
}

export function chunkText(text: string): Array<{ index: number; content: string; start: number; end: number }> {
  if (!text) return [];
  const chunks: Array<{ index: number; content: string; start: number; end: number }> = [];
  let start = 0;
  let index = 0;

  while (start < text.length) {
    let end = Math.min(start + CHUNK_SIZE, text.length);
    // Try to break on a paragraph or sentence boundary when possible
    if (end < text.length) {
      const slice = text.slice(start, end);
      const lastParagraph = slice.lastIndexOf('\n\n');
      const lastPeriod = slice.lastIndexOf('. ');
      if (lastParagraph > CHUNK_SIZE * 0.6) {
        end = start + lastParagraph;
      } else if (lastPeriod > CHUNK_SIZE * 0.6) {
        end = start + lastPeriod + 1;
      }
    }

    const content = text.slice(start, end).trim();
    if (content.length > 0) {
      chunks.push({ index, content, start, end });
      index += 1;
    }

    if (end >= text.length) break;
    start = Math.max(end - CHUNK_OVERLAP, start + 1);
  }

  return chunks;
}

export function saveDocumentChunks(documentId: string, text: string): void {
  const db = getDb();
  const chunks = chunkText(text);
  const insert = db.prepare(
    'INSERT INTO document_chunks (id, document_id, chunk_index, content, char_start, char_end) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const chunk of chunks) {
    insert.run(crypto.randomUUID(), documentId, chunk.index, chunk.content, chunk.start, chunk.end);
  }
}

export function getRelevantDocumentContext(documentId: string, query: string, maxChars = 18000): string {
  const db = getDb();
  const chunks = normalizeRows<DocumentChunkRecord>(
    db
      .prepare('SELECT id, document_id, chunk_index, content, char_start, char_end FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC')
      .all(documentId)
  );

  if (chunks.length === 0) return '';

  const totalLength = chunks.reduce((sum, c) => sum + c.content.length, 0);
  if (totalLength <= maxChars) {
    return chunks.map((c) => `[Section ${c.chunk_index + 1}]\n${c.content}`).join('\n\n');
  }

  // Score chunks by keyword overlap with query
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const scored = chunks.map((chunk) => {
    const lower = chunk.content.toLowerCase();
    let score = 0;
    for (const term of terms) {
      const occurrences = lower.split(term).length - 1;
      score += Math.min(occurrences, 5);
    }
    // Slight preference for intro chunks when asking general summary questions
    if (chunk.chunk_index < 2) score += 0.5;
    return { chunk, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunk.chunk_index - b.chunk.chunk_index);

  const selected: DocumentChunkRecord[] = [];
  let used = 0;
  for (const item of scored) {
    if (used + item.chunk.content.length > maxChars && selected.length > 0) continue;
    selected.push(item.chunk);
    used += item.chunk.content.length;
    if (used >= maxChars) break;
  }

  selected.sort((a, b) => a.chunk_index - b.chunk_index);
  return selected.map((c) => `[Section ${c.chunk_index + 1}]\n${c.content}`).join('\n\n');
}
