import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  GitCompare,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api';
import { formatBytes, formatIstDateTime } from '../../lib/time';
import type { DocumentItem } from '../../types';
import { MarkdownRenderer } from '../chat/MarkdownRenderer';
import { ConfirmModal } from '../ui/ConfirmModal';
import { EmptyState } from '../ui/EmptyState';
import { GlassCard } from '../ui/GlassCard';
import { LoadingSpinner } from '../ui/LoadingSpinner';

interface QaEntry {
  question: string;
  answer: string;
  usedExcerptChars: number;
}

interface DocumentsViewProps {
  onDataMutated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function DocumentsView({ onDataMutated, onToast }: DocumentsViewProps) {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<DocumentItem | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [compareQuestion, setCompareQuestion] = useState(
    'Compare these documents: highlight key similarities, differences, figures, and takeaways.'
  );
  const [compareAnswer, setCompareAnswer] = useState<string | null>(null);
  const [comparing, setComparing] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<Record<string, QaEntry[]>>({});
  const [deleteTarget, setDeleteTarget] = useState<DocumentItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadDocuments = useCallback(async () => {
    try {
      const { documents: list } = await api.listDocuments();
      setDocuments(list);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleSelectDoc = async (doc: DocumentItem) => {
    if (compareMode) {
      setCompareIds((prev) => {
        if (prev.includes(doc.id)) return prev.filter((id) => id !== doc.id);
        if (prev.length >= 4) {
          onToast('info', 'Select up to 4 documents to compare at once.');
          return prev;
        }
        return [...prev, doc.id];
      });
      return;
    }

    setLoadingDetail(true);
    try {
      const { document } = await api.getDocument(doc.id);
      setSelectedDoc(document);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not load document preview.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      onToast('error', 'Please upload a valid PDF file (.pdf).');
      return;
    }
    setUploading(true);
    try {
      const { document } = await api.uploadDocument(file);
      setDocuments((prev) => [document, ...prev]);
      onDataMutated();
      onToast('success', `Extracted ${document.page_count} page(s) from "${document.original_name}".`);
      if (!compareMode) {
        handleSelectDoc(document);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'PDF upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSummarize = async () => {
    if (!selectedDoc || summarizing) return;
    setSummarizing(true);
    try {
      const res = await api.summarizeDocument(selectedDoc.id);
      setQaHistory((prev) => ({
        ...prev,
        [selectedDoc.id]: [
          ...(prev[selectedDoc.id] || []),
          {
            question: 'Executive Summary & Key Takeaways',
            answer: res.summary,
            usedExcerptChars: res.usedExcerptChars,
          },
        ],
      }));
      onToast('success', 'Summary generated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Summary generation failed.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc || !question.trim() || asking) return;
    const q = question.trim();
    setAsking(true);
    try {
      const res = await api.askDocument(selectedDoc.id, q);
      setQaHistory((prev) => ({
        ...prev,
        [selectedDoc.id]: [
          ...(prev[selectedDoc.id] || []),
          { question: q, answer: res.answer, usedExcerptChars: res.usedExcerptChars },
        ],
      }));
      setQuestion('');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not answer document question.');
    } finally {
      setAsking(false);
    }
  };

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (compareIds.length < 2 || comparing) return;
    setComparing(true);
    setCompareAnswer(null);
    try {
      const res = await api.compareDocuments(compareIds, compareQuestion.trim());
      setCompareAnswer(res.answer);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Document comparison failed.');
    } finally {
      setComparing(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteDocument(deleteTarget.id);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setCompareIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      if (selectedDoc?.id === deleteTarget.id) setSelectedDoc(null);
      setDeleteTarget(null);
      onDataMutated();
      onToast('success', 'Document deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const activeQa = selectedDoc ? qaHistory[selectedDoc.id] || [] : [];

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Drop zone */}
      <GlassCard>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const file = e.dataTransfer.files?.[0];
            if (file) handleUploadFile(file);
          }}
          className={`rounded-2xl border-2 border-dashed p-7 text-center transition-all ${
            dragActive
              ? 'border-sky-400 bg-sky-500/10'
              : 'border-slate-700/80 hover:border-sky-400/45 bg-[#050b16]/50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUploadFile(file);
              e.target.value = '';
            }}
          />
          <div className="w-12 h-12 rounded-2xl bg-violet-500/12 border border-violet-400/30 flex items-center justify-center mx-auto mb-3">
            {uploading ? (
              <Loader2 className="w-6 h-6 text-violet-300 animate-spin" />
            ) : (
              <Upload className="w-6 h-6 text-violet-300" />
            )}
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            {uploading ? 'Extracting PDF Content...' : 'Upload PDF Document'}
          </h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            Drag and drop PDFs here. Summarize files, extract insights, ask questions, or compare multiple documents with RamVerse AI.
          </p>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-4 px-5 py-2 rounded-xl bg-gradient-to-r from-violet-500 to-indigo-500 hover:from-violet-400 hover:to-indigo-400 text-white text-sm font-medium disabled:opacity-50"
          >
            Select PDF File
          </button>
        </div>
      </GlassCard>

      {/* Library + Inspector/Q&A or Compare */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <GlassCard className="lg:col-span-1">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-sm font-semibold text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-violet-300" />
              Library ({documents.length})
            </h3>
            {documents.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setCompareMode((v) => !v);
                  setCompareAnswer(null);
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                  compareMode
                    ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                    : 'bg-white/[0.03] border-slate-700/80 text-slate-300 hover:text-white'
                }`}
              >
                <GitCompare className="w-3 h-3" />
                {compareMode ? 'Exit Compare' : 'Compare'}
              </button>
            )}
          </div>

          {compareMode && (
            <p className="text-[11px] text-sky-300/90 mb-3 font-mono">
              Select 2–4 PDFs to compare ({compareIds.length} selected)
            </p>
          )}

          {loading ? (
            <LoadingSpinner label="Loading library" />
          ) : documents.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No PDFs uploaded"
              description="Upload a document above to summarize, analyze, or compare."
            />
          ) : (
            <ul className="space-y-2">
              {documents.map((doc) => {
                const isSelected = compareMode
                  ? compareIds.includes(doc.id)
                  : selectedDoc?.id === doc.id;
                return (
                  <li
                    key={doc.id}
                    onClick={() => handleSelectDoc(doc)}
                    className={`p-3 rounded-xl border cursor-pointer transition-all flex items-start gap-2.5 ${
                      isSelected
                        ? 'bg-violet-500/15 border-violet-400/45'
                        : 'bg-[#050b16]/60 border-slate-800/80 hover:border-slate-700'
                    }`}
                  >
                    {compareMode ? (
                      isSelected ? (
                        <CheckSquare className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                      )
                    ) : (
                      <FileText className="w-4 h-4 text-violet-300 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-slate-100 truncate">{doc.original_name}</p>
                      <p className="text-[10px] font-mono text-slate-500 mt-1">
                        {doc.page_count} pg • {formatBytes(doc.size_bytes)}
                      </p>
                    </div>
                    {!compareMode && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteTarget(doc);
                        }}
                        className="p-1 text-slate-500 hover:text-rose-400"
                        aria-label={`Delete ${doc.original_name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </GlassCard>

        {/* Right Panel: Compare Mode OR Single Document Q&A */}
        <GlassCard className="lg:col-span-2 flex flex-col min-h-[440px]">
          {compareMode ? (
            <div className="flex flex-col h-full gap-4">
              <div className="pb-3 border-b border-slate-800/80">
                <h3 className="font-display text-base font-semibold text-white flex items-center gap-2">
                  <GitCompare className="w-4 h-4 text-sky-300" />
                  Multi-Document Comparison
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Compare 2–4 PDFs side by side using Gemini.
                </p>
              </div>

              <form onSubmit={handleCompare} className="space-y-3">
                <textarea
                  rows={2}
                  value={compareQuestion}
                  onChange={(e) => setCompareQuestion(e.target.value)}
                  className="w-full rounded-xl bg-[#050b16]/80 border border-slate-700 focus:border-sky-400 focus:outline-none px-3.5 py-2.5 text-sm text-white resize-none"
                />
                <button
                  type="submit"
                  disabled={compareIds.length < 2 || comparing}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-400 text-slate-950 font-semibold text-sm disabled:opacity-40"
                >
                  {comparing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Comparing {compareIds.length} PDFs...
                    </>
                  ) : (
                    <>
                      <GitCompare className="w-4 h-4" />
                      Compare Selected ({compareIds.length})
                    </>
                  )}
                </button>
              </form>

              <div className="flex-1 overflow-y-auto pt-2">
                {compareAnswer ? (
                  <div className="rounded-2xl p-4 bg-[#070f1e]/90 border border-slate-800">
                    <MarkdownRenderer content={compareAnswer} />
                  </div>
                ) : (
                  <EmptyState
                    icon={GitCompare}
                    title="Select documents from the library"
                    description="Pick at least 2 PDFs on the left and click Compare to get a structured comparison table."
                  />
                )}
              </div>
            </div>
          ) : !selectedDoc ? (
            <div className="flex-1 flex items-center justify-center">
              <EmptyState
                icon={MessageSquare}
                title="Select a PDF document"
                description="Choose a document from the library to summarize, inspect extracted text, and ask Gemini questions."
              />
            </div>
          ) : loadingDetail ? (
            <LoadingSpinner label="Loading extracted text" />
          ) : (
            <div className="flex flex-col h-full gap-4">
              <div className="pb-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-semibold text-white truncate">
                    {selectedDoc.original_name}
                  </h3>
                  <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                    {selectedDoc.page_count} page(s) • {selectedDoc.text_length.toLocaleString()} chars • {formatIstDateTime(selectedDoc.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={summarizing}
                  onClick={handleSummarize}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 text-xs font-medium disabled:opacity-50"
                >
                  {summarizing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Quick Summarize
                </button>
              </div>

              <details className="rounded-xl bg-[#050b16]/70 border border-slate-800/80">
                <summary className="px-3.5 py-2 text-xs font-mono text-sky-300 cursor-pointer select-none">
                  View Extracted Text Preview
                </summary>
                <div className="px-3.5 pb-3 max-h-48 overflow-y-auto text-xs font-mono text-slate-300 whitespace-pre-wrap leading-relaxed border-t border-slate-800/80 pt-2.5">
                  {selectedDoc.preview || 'No text could be extracted (this PDF may be scanned images).'}
                  {selectedDoc.truncated && (
                    <p className="mt-2 text-slate-500 italic">
                      [Preview truncated — full text is indexed for Gemini Q&amp;A]
                    </p>
                  )}
                </div>
              </details>

              <div className="flex-1 overflow-y-auto space-y-4 min-h-[180px] pr-1">
                {activeQa.length === 0 ? (
                  <div className="text-center py-8">
                    <Sparkles className="w-7 h-7 text-sky-400/60 mx-auto mb-2" />
                    <p className="text-sm text-slate-300">Ask anything about this PDF</p>
                    <div className="flex flex-wrap justify-center gap-2 mt-3">
                      {['Extract key facts and dates', 'List action items mentioned'].map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => setQuestion(q)}
                          className="text-xs px-3 py-1.5 rounded-lg bg-white/[0.04] border border-slate-700 text-slate-300 hover:border-sky-400/40"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  activeQa.map((entry, i) => (
                    <div key={i} className="space-y-2">
                      <div className="ml-auto max-w-[85%] rounded-2xl px-4 py-2.5 bg-sky-500/20 border border-sky-400/30 text-sm text-white">
                        {entry.question}
                      </div>
                      <div className="max-w-[94%] rounded-2xl px-4 py-3 bg-[#081020]/90 border border-slate-800">
                        <MarkdownRenderer content={entry.answer} />
                      </div>
                    </div>
                  ))
                )}
                {(asking || summarizing) && (
                  <div className="flex items-center gap-2 text-xs font-mono text-sky-300">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {summarizing ? 'Generating executive summary...' : 'Analyzing document sections with Gemini...'}
                  </div>
                )}
              </div>

              <form onSubmit={handleAsk} className="flex gap-2 pt-2 border-t border-slate-800/80">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask a question about this PDF..."
                  className="flex-1 rounded-xl bg-[#050b16]/80 border border-slate-700 focus:border-violet-400 focus:outline-none px-4 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={!question.trim() || asking}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-medium inline-flex items-center gap-1.5 disabled:opacity-40"
                >
                  <Send className="w-4 h-4" /> Ask
                </button>
              </form>
            </div>
          )}
        </GlassCard>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Delete PDF Document"
        description={`Delete "${deleteTarget?.original_name || ''}" and remove its extracted text from RamVerse AI?`}
        confirmLabel="Delete PDF"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
