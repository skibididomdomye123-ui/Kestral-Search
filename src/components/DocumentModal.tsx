import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Link2, Trash2, X } from 'lucide-react';
import { fetchDocumentDetail } from '../api';
import type { DocumentDetail } from '../engine/types';

interface DocumentModalProps {
  docId: string | null;
  onClose: () => void;
  onOpenDoc: (id: string) => void;
  onSearchTerm: (term: string) => void;
  onDeleteDoc?: (id: string) => Promise<void>;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function DocumentModal({
  docId,
  onClose,
  onOpenDoc,
  onSearchTerm,
  onDeleteDoc,
}: DocumentModalProps) {
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!docId) {
      setDoc(null);
      setError(null);
      setConfirmDelete(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setConfirmDelete(false);

    fetchDocumentDetail(docId)
      .then((detail) => {
        if (!cancelled) setDoc(detail);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load cached page.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [docId]);

  useEffect(() => {
    if (!docId) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [docId, onClose]);

  if (!docId) return null;

  async function handleDelete() {
    if (!doc || !onDeleteDoc) return;
    setDeleting(true);
    try {
      await onDeleteDoc(doc.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 backdrop-blur-[2px] p-4 sm:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={doc ? `Cached document: ${doc.title}` : 'Cached document viewer'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-[0_20px_50px_rgba(15,23,42,0.16)] overflow-hidden my-4">
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2 text-xs text-slate-600 min-w-0">
            <span className="font-medium text-slate-800 whitespace-nowrap">Cached copy</span>
            {doc && (
              <>
                <span aria-hidden="true">·</span>
                <span className="truncate font-mono">{doc.url}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cached document viewer"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 sm:p-8 max-h-[78vh] overflow-y-auto">
          {loading && (
            <div className="space-y-4 animate-pulse" aria-busy="true">
              <div className="h-7 bg-slate-100 rounded w-3/4" />
              <div className="h-4 bg-slate-100 rounded w-1/2" />
              <div className="space-y-2 pt-4">
                <div className="h-4 bg-slate-100 rounded w-full" />
                <div className="h-4 bg-slate-100 rounded w-11/12" />
                <div className="h-4 bg-slate-100 rounded w-5/6" />
              </div>
            </div>
          )}

          {!loading && error && (
            <div className="py-8 text-center">
              <p className="text-sm text-rose-700 font-medium">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="mt-4 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          )}

          {!loading && doc && (
            <div className="space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
                  <span>{doc.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{doc.source === 'seed' ? 'Seed corpus' : doc.source === 'crawled' ? 'Crawled page' : 'Custom page'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{doc.wordCount} words</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">PageRank {doc.pageRank.toFixed(4)}</span>
                </div>
                <h2 className="text-2xl font-bold text-slate-900 tracking-tight text-balance">
                  {doc.title}
                </h2>
              </div>

              {doc.headings.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 pb-4 border-b border-slate-100">
                  <span className="font-medium text-slate-800">Sections:</span>
                  {doc.headings.map((heading, idx) => (
                    <span key={`${heading}-${idx}`}>
                      {heading}
                      {idx < doc.headings.length - 1 ? <span className="ml-4 text-slate-300" aria-hidden="true">/</span> : null}
                    </span>
                  ))}
                </div>
              )}

              <div className="text-[15px] leading-7 text-slate-700 whitespace-pre-line max-w-[68ch]">
                {doc.body}
              </div>

              <div className="pt-6 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2.5 flex items-center gap-1.5">
                    <ArrowLeft className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    Incoming links ({doc.inlinkDocs.length})
                  </h3>
                  {doc.inlinkDocs.length === 0 ? (
                    <p className="text-xs text-slate-500">No indexed pages link to this document yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {doc.inlinkDocs.map((link) => (
                        <li key={link.id}>
                          <button
                            type="button"
                            onClick={() => onOpenDoc(link.id)}
                            className="text-left text-xs text-blue-700 hover:underline cursor-pointer"
                          >
                            {link.title} <span className="text-slate-400">· {link.domain}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-slate-900 mb-2.5 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                    Outgoing indexed links ({doc.outlinkDocs.length})
                  </h3>
                  {doc.outlinkDocs.length === 0 ? (
                    <p className="text-xs text-slate-500">No outgoing links point to other indexed documents.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {doc.outlinkDocs.map((link) => (
                        <li key={link.id}>
                          <button
                            type="button"
                            onClick={() => onOpenDoc(link.id)}
                            className="text-left text-xs text-blue-700 hover:underline cursor-pointer"
                          >
                            {link.title} <span className="text-slate-400">· {link.domain}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="pt-5 border-t border-slate-100">
                <h3 className="text-xs font-semibold text-slate-900 mb-2">Most frequent indexed terms</h3>
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                  {doc.topTerms.map((t) => (
                    <button
                      key={t.term}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSearchTerm(t.sampleForm || t.term);
                      }}
                      className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                    >
                      {t.sampleForm || t.term}{' '}
                      <span className="font-mono text-slate-400 tabular-nums">×{t.tf}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {!loading && doc && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 border-t border-slate-200 bg-slate-50">
            <div className="flex items-center gap-3">
              {doc.source === 'crawled' && isSafeHttpUrl(doc.url) && (
                <a
                  href={doc.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 hover:underline whitespace-nowrap"
                >
                  Open original page
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              )}
              <span className="text-xs text-slate-500 tabular-nums">
                Indexed {new Date(doc.indexedAt).toLocaleDateString()}
              </span>
            </div>

            {onDeleteDoc && (
              <div className="flex items-center gap-2">
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove from index
                  </button>
                ) : (
                  <>
                    <span className="text-xs text-slate-600">Remove this document?</span>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 rounded-md cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      className="px-3 py-1 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white rounded-md disabled:opacity-60 cursor-pointer"
                    >
                      {deleting ? 'Removing…' : 'Confirm'}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
