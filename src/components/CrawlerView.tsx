import { useEffect, useState } from 'react';
import { Globe, Loader2, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import {
  addDocument,
  deleteDocument,
  fetchDocuments,
  resetCorpus,
  runCrawl,
  type DocumentSummary,
} from '../api';
import type { CorpusStats, CrawlResponse } from '../engine/types';

interface CrawlerViewProps {
  onStatsUpdated: (stats: CorpusStats) => void;
  onOpenDoc: (id: string) => void;
  initialTab?: 'crawl' | 'manual';
}

export function CrawlerView({
  onStatsUpdated,
  onOpenDoc,
  initialTab = 'crawl',
}: CrawlerViewProps) {
  const [mode, setMode] = useState<'crawl' | 'manual'>(initialTab);
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [docFilter, setDocFilter] = useState('');

  // Crawl form state
  const [crawlUrl, setCrawlUrl] = useState('');
  const [maxPages, setMaxPages] = useState(3);
  const [maxDepth, setMaxDepth] = useState(1);
  const [sameDomainOnly, setSameDomainOnly] = useState(true);
  const [crawlCategory, setCrawlCategory] = useState('Web Crawl');
  const [crawling, setCrawling] = useState(false);
  const [crawlError, setCrawlError] = useState<string | null>(null);
  const [crawlReport, setCrawlReport] = useState<CrawlResponse | null>(null);

  // Manual document form state
  const [docTitle, setDocTitle] = useState('');
  const [docUrl, setDocUrl] = useState('');
  const [docCategory, setDocCategory] = useState('Search & IR');
  const [docBody, setDocBody] = useState('');
  const [docOutlinks, setDocOutlinks] = useState('');
  const [submittingDoc, setSubmittingDoc] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docSuccess, setDocSuccess] = useState<string | null>(null);

  // Reset confirmation dialog
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setMode(initialTab);
  }, [initialTab]);

  async function refreshDocuments() {
    setLoadingDocs(true);
    try {
      const res = await fetchDocuments();
      setDocuments(res.documents);
      onStatsUpdated(res.stats);
    } catch {
      // Keep previous list on transient failure
    } finally {
      setLoadingDocs(false);
    }
  }

  useEffect(() => {
    refreshDocuments();
  }, []);

  async function handleCrawlSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCrawlError(null);
    setCrawlReport(null);
    if (!crawlUrl.trim()) {
      setCrawlError('Enter a starting URL (e.g. https://example.com).');
      return;
    }

    setCrawling(true);
    try {
      const report = await runCrawl({
        url: crawlUrl.trim(),
        maxPages,
        maxDepth,
        sameDomainOnly,
        category: crawlCategory.trim() || 'Web Crawl',
      });
      setCrawlReport(report);
      onStatsUpdated(report.stats);
      await refreshDocuments();
    } catch (err) {
      setCrawlError(err instanceof Error ? err.message : 'Crawl failed.');
    } finally {
      setCrawling(false);
    }
  }

  async function handleAddDocSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDocError(null);
    setDocSuccess(null);

    if (docTitle.trim().length < 2) {
      setDocError('Title must be at least 2 characters.');
      return;
    }
    if (docBody.trim().length < 20) {
      setDocError('Content must be at least 20 characters.');
      return;
    }

    const outlinks = docOutlinks
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSubmittingDoc(true);
    try {
      const res = await addDocument({
        title: docTitle.trim(),
        url: docUrl.trim(),
        category: docCategory.trim() || 'Custom',
        headings: [],
        body: docBody.trim(),
        outlinks,
      });
      setDocSuccess(
        `${res.status === 'indexed' ? 'Indexed' : 'Updated'} "${res.document.title}" and recomputed PageRank.`
      );
      setDocTitle('');
      setDocUrl('');
      setDocBody('');
      setDocOutlinks('');
      onStatsUpdated(res.stats);
      await refreshDocuments();
    } catch (err) {
      setDocError(err instanceof Error ? err.message : 'Could not index document.');
    } finally {
      setSubmittingDoc(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await deleteDocument(id);
      onStatsUpdated(res.stats);
      setDocuments((prev) => prev.filter((d) => d.id !== id));
    } catch {
      // Ignore silently or keep row
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      const res = await resetCorpus();
      onStatsUpdated(res.stats);
      setShowResetConfirm(false);
      await refreshDocuments();
    } finally {
      setResetting(false);
    }
  }

  const filteredDocs = documents.filter((d) => {
    const q = docFilter.trim().toLowerCase();
    if (!q) return true;
    return (
      d.title.toLowerCase().includes(q) ||
      d.domain.toLowerCase().includes(q) ||
      d.category.toLowerCase().includes(q)
    );
  });

  return (
    <main className="max-w-5xl mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.02em] text-slate-900">
            Crawler &amp; Corpus
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-xl">
            Crawl live web pages with breadth-first discovery or add custom documents directly into
            the inverted index and link graph.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setMode('crawl')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'crawl' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Crawl URL
          </button>
          <button
            type="button"
            onClick={() => setMode('manual')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              mode === 'manual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Add Document
          </button>
        </div>
      </div>

      {/* Form Panel */}
      <section className="bg-slate-50 border border-slate-200 rounded-xl p-6">
        {mode === 'crawl' ? (
          <form onSubmit={handleCrawlSubmit} className="space-y-5">
            <div>
              <label htmlFor="crawl-url" className="block text-xs font-semibold text-slate-800 mb-1.5">
                Starting URL
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  id="crawl-url"
                  type="url"
                  value={crawlUrl}
                  onChange={(e) => setCrawlUrl(e.target.value)}
                  placeholder="https://example.org"
                  className="flex-1 bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={crawling}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2 text-sm font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {crawling ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      Crawling…
                    </>
                  ) : (
                    <>
                      <Globe className="w-4 h-4" aria-hidden="true" />
                      Start crawl
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div>
                <label htmlFor="max-pages" className="block text-xs font-medium text-slate-600 mb-1">
                  Max pages
                </label>
                <select
                  id="max-pages"
                  value={maxPages}
                  onChange={(e) => setMaxPages(Number(e.target.value))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  {[1, 3, 5, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} {n === 1 ? 'page' : 'pages'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="max-depth" className="block text-xs font-medium text-slate-600 mb-1">
                  Link depth
                </label>
                <select
                  id="max-depth"
                  value={maxDepth}
                  onChange={(e) => setMaxDepth(Number(e.target.value))}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                >
                  <option value={0}>Seed page only (0)</option>
                  <option value={1}>Direct links (1)</option>
                  <option value={2}>Two hops (2)</option>
                </select>
              </div>
              <div>
                <label htmlFor="crawl-category" className="block text-xs font-medium text-slate-600 mb-1">
                  Category label
                </label>
                <input
                  id="crawl-category"
                  type="text"
                  value={crawlCategory}
                  onChange={(e) => setCrawlCategory(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sameDomainOnly}
                    onChange={(e) => setSameDomainOnly(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  Stay on same domain
                </label>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Public HTTP/HTTPS pages only. Local, private, and cloud metadata addresses are blocked
              across redirects; each page is capped at 1.5 MB.
            </p>

            {crawlError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                {crawlError}
              </div>
            )}

            {crawlReport && (
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span className="font-semibold text-slate-900">
                    Finished in {crawlReport.durationMs} ms
                  </span>
                  <span>{crawlReport.pagesIndexed} newly indexed</span>
                  <span>{crawlReport.pagesUpdated} updated</span>
                  <span>{crawlReport.pagesAttempted} visited</span>
                </div>
                <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-2 px-3 font-medium">Status</th>
                        <th className="py-2 px-3 font-medium">URL / Page</th>
                        <th className="py-2 px-3 font-medium text-right">Words</th>
                        <th className="py-2 px-3 font-medium text-right">Links</th>
                      </tr>
                    </thead>
                    <tbody>
                      {crawlReport.outcomes.map((o) => (
                        <tr key={o.url} className="border-b border-slate-100 last:border-0">
                          <td className="py-2 px-3 font-medium capitalize text-slate-800">
                            {o.status}
                          </td>
                          <td className="py-2 px-3 max-w-md truncate">
                            <div className="text-slate-900 truncate">{o.title || o.url}</div>
                            {o.message && <div className="text-rose-700">{o.message}</div>}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {o.wordCount ?? '—'}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                            {o.linksFound ?? '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </form>
        ) : (
          <form onSubmit={handleAddDocSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="doc-title" className="block text-xs font-semibold text-slate-800 mb-1">
                  Title
                </label>
                <input
                  id="doc-title"
                  type="text"
                  value={docTitle}
                  onChange={(e) => setDocTitle(e.target.value)}
                  placeholder="e.g. Quantum Trie Indexing"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="doc-category" className="block text-xs font-semibold text-slate-800 mb-1">
                  Category
                </label>
                <input
                  id="doc-category"
                  type="text"
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  placeholder="Search & IR"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="doc-url" className="block text-xs font-medium text-slate-700 mb-1">
                  URL (optional)
                </label>
                <input
                  id="doc-url"
                  type="text"
                  value={docUrl}
                  onChange={(e) => setDocUrl(e.target.value)}
                  placeholder="https://notes.example.org/quantum-trie"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                />
              </div>
              <div>
                <label htmlFor="doc-outlinks" className="block text-xs font-medium text-slate-700 mb-1">
                  Outgoing links (comma or newline separated)
                </label>
                <input
                  id="doc-outlinks"
                  type="text"
                  value={docOutlinks}
                  onChange={(e) => setDocOutlinks(e.target.value)}
                  placeholder="https://wiki-ir.org/inverted-index"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 font-mono focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="doc-body" className="block text-xs font-semibold text-slate-800 mb-1">
                Document content
              </label>
              <textarea
                id="doc-body"
                rows={5}
                value={docBody}
                onChange={(e) => setDocBody(e.target.value)}
                placeholder="Write or paste readable prose. It will be tokenized, Porter-stemmed, added to the inverted index, and linked into PageRank immediately."
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-blue-600"
              />
            </div>

            {docError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
                {docError}
              </div>
            )}
            {docSuccess && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
                {docSuccess}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingDoc}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                {submittingDoc ? 'Indexing…' : 'Index document'}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Indexed Corpus Table */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900 tabular-nums">
            Indexed documents ({documents.length})
          </h2>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={docFilter}
                onChange={(e) => setDocFilter(e.target.value)}
                placeholder="Filter by title or domain"
                aria-label="Filter indexed documents"
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>

            {!showResetConfirm ? (
              <button
                type="button"
                onClick={() => setShowResetConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset corpus
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-600">Restore seed corpus?</span>
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(false)}
                  className="px-2 py-1 text-slate-600 hover:bg-slate-100 rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleReset}
                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-medium rounded disabled:opacity-60 cursor-pointer"
                >
                  {resetting ? 'Resetting…' : 'Restore'}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-xl bg-white">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <th className="py-2.5 px-4 font-medium">Document</th>
                <th className="py-2.5 px-3 font-medium">Category</th>
                <th className="py-2.5 px-3 font-medium">Source</th>
                <th className="py-2.5 px-3 font-medium text-right">Words</th>
                <th className="py-2.5 px-3 font-medium text-right">Links (In/Out)</th>
                <th className="py-2.5 px-3 font-medium text-right">PageRank</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {loadingDocs ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Loading indexed documents…
                  </td>
                </tr>
              ) : filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">
                    No documents match your filter.
                  </td>
                </tr>
              ) : (
                filteredDocs.map((doc) => (
                  <tr key={doc.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 max-w-xs">
                      <button
                        type="button"
                        onClick={() => onOpenDoc(doc.id)}
                        className="text-left font-medium text-slate-900 hover:text-blue-700 hover:underline block truncate max-w-full cursor-pointer"
                      >
                        {doc.title}
                      </button>
                      <span className="font-mono text-slate-400 text-[11px]">{doc.domain}</span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">{doc.category}</td>
                    <td className="py-2.5 px-3 text-slate-500 capitalize whitespace-nowrap">
                      {doc.source}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {doc.wordCount}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {doc.inlinks} / {doc.outlinks}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-900">
                      {doc.pageRank.toFixed(4)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(doc.id)}
                        aria-label={`Remove ${doc.title}`}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
