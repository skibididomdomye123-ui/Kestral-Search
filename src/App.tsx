import { useCallback, useEffect, useState } from 'react';
import { deleteDocument, fetchStats, searchCorpus, unifiedWebSearch } from './api';
import { CrawlerView } from './components/CrawlerView';
import { DocumentModal } from './components/DocumentModal';
import { IndexView } from './components/IndexView';
import { RankingView } from './components/RankingView';
import { SearchView } from './components/SearchView';
import type { SearchVertical, UnifiedSearchResponse } from './engine/metaParser';
import type { CorpusStats, SearchResponse, SortMode } from './engine/types';

type ActiveRoute = 'search' | 'crawler' | 'index' | 'ranking';

const RECENT_KEY = 'kestrel_recent_searches_v1';

const NAV_ITEMS: { id: ActiveRoute; label: string }[] = [
  { id: 'search', label: 'Search' },
  { id: 'crawler', label: 'Crawler' },
  { id: 'index', label: 'Index' },
  { id: 'ranking', label: 'Ranking' },
];

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('search');
  const [crawlerTab, setCrawlerTab] = useState<'crawl' | 'manual'>('crawl');
  const [stats, setStats] = useState<CorpusStats | null>(null);

  // Search state
  const [queryInput, setQueryInput] = useState('');
  const [vertical, setVertical] = useState<SearchVertical>('all');
  const [webResponse, setWebResponse] = useState<UnifiedSearchResponse | null>(null);
  const [localResponse, setLocalResponse] = useState<SearchResponse | null>(null);
  const [localCorrection, setLocalCorrection] = useState<{
    originalQuery: string;
    correctedQuery: string;
  } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);

  // Cached document modal
  const [openDocId, setOpenDocId] = useState<string | null>(null);

  useEffect(() => {
    fetchStats()
      .then((s) => setStats(s))
      .catch(() => {});
  }, []);

  function recordRecent(q: string) {
    const trimmed = q.trim();
    if (!trimmed) return;
    setRecentSearches((prev) => {
      const next = [trimmed, ...prev.filter((item) => item.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  function handleClearRecent() {
    setRecentSearches([]);
    try {
      localStorage.removeItem(RECENT_KEY);
    } catch {
      // ignore
    }
  }

  function handleRemoveRecent(target: string) {
    setRecentSearches((prev) => {
      const next = prev.filter((item) => item !== target);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  const executeSearch = useCallback(
    async (
      rawQuery: string,
      opts: { vertical?: SearchVertical; category?: string | null; sort?: SortMode; raw?: boolean } = {}
    ) => {
      const trimmed = rawQuery.trim();
      const targetVertical = opts.vertical ?? vertical;
      if (!trimmed) {
        setWebResponse(null);
        setLocalResponse(null);
        setLocalCorrection(null);
        setSearchError(null);
        return;
      }

      setRoute('search');
      setVertical(targetVertical);
      setSearchLoading(true);
      setSearchError(null);
      setLocalCorrection(null);
      recordRecent(trimmed);

      try {
        if (targetVertical === 'local') {
          const res = await searchCorpus(trimmed, {
            category: opts.category,
            sort: opts.sort,
          });
          if (!opts.raw && res.totalMatches === 0 && res.didYouMean) {
            const corrected = await searchCorpus(res.didYouMean, {
              category: opts.category,
              sort: opts.sort,
            });
            setLocalCorrection({ originalQuery: trimmed, correctedQuery: res.didYouMean });
            setLocalResponse(corrected);
          } else {
            setLocalResponse(res);
          }
        } else {
          const res = await unifiedWebSearch(trimmed, targetVertical, { raw: opts.raw });
          setWebResponse(res);
        }
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : 'Search request failed.');
      } finally {
        setSearchLoading(false);
      }
    },
    [vertical]
  );

  function handleResetHome() {
    setRoute('search');
    setQueryInput('');
    setWebResponse(null);
    setLocalResponse(null);
    setLocalCorrection(null);
    setSearchError(null);
  }

  function handleOpenAddDocument() {
    setCrawlerTab('manual');
    setRoute('crawler');
  }

  function handleSearchTermFromInspector(term: string) {
    setQueryInput(term);
    executeSearch(term, { vertical: 'local' });
  }

  async function handleDeleteDoc(id: string) {
    const res = await deleteDocument(id);
    setStats(res.stats);
    if (localResponse && vertical === 'local') {
      await executeSearch(localResponse.query, {
        vertical: 'local',
        category: localResponse.activeCategory,
        sort: localResponse.sort,
      });
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-900">
      {/* Strict 3-zone top bar */}
      <header className="w-full border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Single-element brand wordmark */}
          <button
            type="button"
            onClick={handleResetHome}
            className="font-display text-lg sm:text-xl font-bold tracking-[-0.03em] text-slate-900 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Kestrel
          </button>

          {/* Zone 2: 4 single-line text nav links */}
          <nav aria-label="Primary navigation" className="flex items-center gap-3.5 sm:gap-7">
            {NAV_ITEMS.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'crawler') setCrawlerTab('crawl');
                    setRoute(item.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative py-5 text-[13px] sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'text-blue-700'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-[2px] bg-blue-700"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <button
            type="button"
            onClick={handleOpenAddDocument}
            className="hidden sm:inline-flex items-center px-4 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            + Index Page
          </button>
        </div>
      </header>

      <div className="flex-1">
        {route === 'search' && (
          <SearchView
            queryInput={queryInput}
            onQueryInputChange={setQueryInput}
            vertical={vertical}
            onVerticalChange={setVertical}
            onExecuteSearch={executeSearch}
            webResponse={webResponse}
            localResponse={localResponse}
            localCorrection={localCorrection}
            loading={searchLoading}
            error={searchError}
            stats={stats}
            recentSearches={recentSearches}
            onClearRecent={handleClearRecent}
            onRemoveRecent={handleRemoveRecent}
            onOpenDoc={(id) => setOpenDocId(id)}
            onStatsUpdated={(s) => setStats(s)}
            onClearSearch={handleResetHome}
            onJumpToCrawler={handleOpenAddDocument}
          />
        )}

        {route === 'crawler' && (
          <CrawlerView
            initialTab={crawlerTab}
            onStatsUpdated={(s) => setStats(s)}
            onOpenDoc={(id) => setOpenDocId(id)}
          />
        )}

        {route === 'index' && (
          <IndexView
            stats={stats}
            onOpenDoc={(id) => setOpenDocId(id)}
            onSearchTerm={handleSearchTermFromInspector}
          />
        )}

        {route === 'ranking' && (
          <RankingView
            onStatsUpdated={(s) => setStats(s)}
            onOpenDoc={(id) => setOpenDocId(id)}
          />
        )}
      </div>

      <footer className="border-t border-slate-200 bg-slate-50/50 mt-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Kestrel Search · Live Web, Wikipedia, Images, News, Code &amp; Local BM25 Engine</span>
          {stats && (
            <span className="tabular-nums">
              {stats.totalDocs} local pages · {stats.totalTerms.toLocaleString()} stems · {stats.totalLinks} links
            </span>
          )}
        </div>
      </footer>

      <DocumentModal
        docId={openDocId}
        onClose={() => setOpenDocId(null)}
        onOpenDoc={(id) => setOpenDocId(id)}
        onSearchTerm={handleSearchTermFromInspector}
        onDeleteDoc={handleDeleteDoc}
      />
    </div>
  );
}
