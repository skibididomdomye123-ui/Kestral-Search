import { useState } from 'react';
import {
  ArrowUpRight,
  BookmarkPlus,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Newspaper,
  Star,
  X,
} from 'lucide-react';
import { addDocument } from '../api';
import type {
  ResultSourceKind,
  SearchVertical,
  UnifiedSearchResponse,
  UnifiedSearchResult,
} from '../engine/metaParser';
import type { CorpusStats, SearchResponse, SearchResultItem, SortMode } from '../engine/types';
import {
  CalculatorCard,
  DictionaryCard,
  KnowledgePanelCard,
  UnitConverterCard,
  WeatherCard,
} from './AnswerCards';
import { ImagesGrid } from './ImagesGrid';
import { SearchBar } from './SearchBar';

interface SearchViewProps {
  queryInput: string;
  onQueryInputChange: (val: string) => void;
  vertical: SearchVertical;
  onVerticalChange: (v: SearchVertical) => void;
  onExecuteSearch: (
    query: string,
    opts?: { vertical?: SearchVertical; category?: string | null; sort?: SortMode; raw?: boolean }
  ) => void;
  webResponse: UnifiedSearchResponse | null;
  localResponse: SearchResponse | null;
  localCorrection?: { originalQuery: string; correctedQuery: string } | null;
  loading: boolean;
  error: string | null;
  stats: CorpusStats | null;
  recentSearches: string[];
  onClearRecent: () => void;
  onRemoveRecent: (q: string) => void;
  onOpenDoc: (id: string) => void;
  onStatsUpdated: (stats: CorpusStats) => void;
  onClearSearch: () => void;
  onJumpToCrawler: () => void;
}

const VERTICAL_TABS: { id: SearchVertical; label: string; icon: typeof Globe }[] = [
  { id: 'all', label: 'All', icon: Globe },
  { id: 'images', label: 'Images', icon: ImageIcon },
  { id: 'news', label: 'News', icon: Newspaper },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'books', label: 'Books', icon: BookOpen },
  { id: 'local', label: 'Local Index', icon: Layers },
];

const HOME_EXAMPLES = [
  { label: 'weather in tokyo', vertical: 'all' as SearchVertical },
  { label: 'minecraft', vertical: 'all' as SearchVertical },
  { label: 'sqrt(144) + 5^2', vertical: 'all' as SearchVertical },
  { label: '100 km to miles', vertical: 'all' as SearchVertical },
  { label: 'define ephemeral', vertical: 'all' as SearchVertical },
  { label: 'james webb telescope', vertical: 'images' as SearchVertical },
  { label: 'space exploration', vertical: 'news' as SearchVertical },
  { label: 'search engine', vertical: 'code' as SearchVertical },
];

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function formatRelativeTime(dateStr?: string): string | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  const diffSec = Math.round((Date.now() - parsed) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(parsed).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function DomainMonogram({ domain }: { domain: string }) {
  const letter = (domain.replace(/^www\./i, '')[0] || '?').toUpperCase();
  const hue =
    domain.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden="true"
      className="w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0"
      style={{
        backgroundColor: `hsl(${hue} 45% 92%)`,
        color: `hsl(${hue} 55% 28%)`,
      }}
    >
      {letter}
    </span>
  );
}

function LocalScoreBreakdown({ item }: { item: SearchResultItem }) {
  const { score } = item;
  return (
    <div className="mt-3 p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-3 mb-3 border-b border-slate-200">
        <div>
          <div className="text-slate-500 mb-0.5">BM25 score</div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums">
            {score.bm25Total.toFixed(4)}
          </div>
        </div>
        <div>
          <div className="text-slate-500 mb-0.5">Phrase bonus</div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums">
            +{score.phraseBonus.toFixed(2)}
          </div>
        </div>
        <div>
          <div className="text-slate-500 mb-0.5">PageRank boost</div>
          <div className="font-mono font-semibold text-slate-900 tabular-nums">
            +{score.pageRankContribution.toFixed(4)}
          </div>
        </div>
        <div>
          <div className="text-slate-500 mb-0.5">Total score</div>
          <div className="font-mono font-semibold text-blue-700 tabular-nums">
            {score.totalScore.toFixed(4)}
          </div>
        </div>
      </div>

      {score.termDetails.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="text-slate-500 border-b border-slate-200">
                <th className="py-1.5 pr-3 font-medium">Stem</th>
                <th className="py-1.5 px-2 font-medium text-right">Raw TF</th>
                <th className="py-1.5 px-2 font-medium text-right">Weighted TF</th>
                <th className="py-1.5 px-2 font-medium text-right">DF</th>
                <th className="py-1.5 px-2 font-medium text-right">IDF</th>
                <th className="py-1.5 pl-2 font-medium text-right">BM25</th>
              </tr>
            </thead>
            <tbody>
              {score.termDetails.map((td) => (
                <tr key={td.term} className="border-b border-slate-100 last:border-0">
                  <td className="py-1.5 pr-3 font-mono text-slate-900">{td.term}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{td.tf}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{td.weightedTf.toFixed(2)}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{td.df}</td>
                  <td className="py-1.5 px-2 text-right font-mono tabular-nums">{td.idf.toFixed(4)}</td>
                  <td className="py-1.5 pl-2 text-right font-mono font-medium tabular-nums">{td.bm25.toFixed(4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function UnifiedScorePanel({ item }: { item: UnifiedSearchResult }) {
  const r = item.ranking;
  return (
    <div className="mt-2.5 p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 tabular-nums">
        <div>
          <div className="text-slate-500">BM25 + phrase</div>
          <div className="font-mono font-semibold text-slate-900">{r.bm25Score.toFixed(3)}</div>
        </div>
        <div>
          <div className="text-slate-500">Title match</div>
          <div className="font-mono font-semibold text-slate-900">{Math.round(r.titleMatchRatio * 100)}%</div>
        </div>
        <div>
          <div className="text-slate-500">Source weight</div>
          <div className="font-mono font-semibold text-slate-900">{r.sourceAuthority.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-slate-500">Consensus</div>
          <div className="font-mono font-semibold text-slate-900">+{r.consensusBoost.toFixed(2)}</div>
        </div>
        <div>
          <div className="text-slate-500">Final rank score</div>
          <div className="font-mono font-semibold text-blue-700">{r.totalScore.toFixed(3)}</div>
        </div>
      </div>
      {r.matchedTerms.length > 0 && (
        <div className="text-[11px] text-slate-500 pt-1.5 border-t border-slate-200">
          Matched stems: <span className="font-mono text-slate-700">{r.matchedTerms.join(', ')}</span>
        </div>
      )}
    </div>
  );
}

export function SearchView({
  queryInput,
  onQueryInputChange,
  vertical,
  onVerticalChange,
  onExecuteSearch,
  webResponse,
  localResponse,
  localCorrection = null,
  loading,
  error,
  stats,
  recentSearches,
  onClearRecent,
  onRemoveRecent,
  onOpenDoc,
  onStatsUpdated,
  onClearSearch,
  onJumpToCrawler,
}: SearchViewProps) {
  const [expandedScores, setExpandedScores] = useState<Record<string, boolean>>({});
  const [sourceFilter, setSourceFilter] = useState<ResultSourceKind | 'all'>('all');
  const [savedIds, setSavedIds] = useState<Record<string, 'saving' | 'saved' | 'error'>>({});
  const [visibleCount, setVisibleCount] = useState(14);

  const hasActiveSearch =
    (vertical === 'local' ? localResponse !== null : webResponse !== null) || loading;

  function toggleScore(id: string) {
    setExpandedScores((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  async function handleSaveToLocalIndex(item: UnifiedSearchResult) {
    if (savedIds[item.id] === 'saved' || savedIds[item.id] === 'saving') return;
    setSavedIds((prev) => ({ ...prev, [item.id]: 'saving' }));
    try {
      const res = await addDocument({
        title: item.title,
        url: item.url,
        category: item.sourceLabel,
        headings: [],
        body: `${item.title}. ${item.snippet}`.padEnd(40, ' '),
        outlinks: [],
      });
      onStatsUpdated(res.stats);
      setSavedIds((prev) => ({ ...prev, [item.id]: 'saved' }));
    } catch {
      setSavedIds((prev) => ({ ...prev, [item.id]: 'error' }));
    }
  }

  function handleTabClick(nextVertical: SearchVertical) {
    setSourceFilter('all');
    setVisibleCount(14);
    onVerticalChange(nextVertical);
    if (queryInput.trim()) {
      onExecuteSearch(queryInput, { vertical: nextVertical, category: null });
    }
  }

  // ---------- HOME SCREEN ----------
  if (!hasActiveSearch) {
    return (
      <main className="max-w-5xl mx-auto px-6 py-16 sm:py-24 flex flex-col items-center">
        <div className="text-center mb-8 max-w-2xl">
          <h1 className="text-[clamp(2.5rem,4.6vw,3.75rem)] font-bold tracking-[-0.035em] text-slate-900 leading-[1.06] text-balance">
            Search anything on the web.
          </h1>
          <p className="mt-3.5 text-base text-slate-600 leading-relaxed max-w-xl mx-auto">
            Live web results, Wikipedia knowledge, images, news, code, books, weather, math,
            and definitions—re-ranked by Kestrel&apos;s own BM25 search engine.
          </p>
        </div>

        {/* Vertical selector on home */}
        <div className="flex flex-wrap items-center justify-center gap-1 p-1 bg-slate-100 rounded-lg mb-4">
          {VERTICAL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = vertical === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onVerticalChange(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <SearchBar
          value={queryInput}
          onChange={onQueryInputChange}
          onSubmit={(q) => onExecuteSearch(q, { vertical })}
          mode={vertical === 'local' ? 'local' : 'live'}
          variant="hero"
          autoFocus
        />

        <div className="mt-6 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-2 text-xs text-slate-500 max-w-3xl">
          <span>Try:</span>
          {HOME_EXAMPLES.map((ex, idx) => (
            <span key={ex.label} className="inline-flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onQueryInputChange(ex.label);
                  onVerticalChange(ex.vertical);
                  onExecuteSearch(ex.label, { vertical: ex.vertical });
                }}
                className="text-slate-700 hover:text-blue-700 hover:underline transition-colors cursor-pointer"
              >
                {ex.label}
                {ex.vertical !== 'all' && (
                  <span className="text-slate-400 ml-1">({ex.vertical})</span>
                )}
              </button>
              {idx < HOME_EXAMPLES.length - 1 && (
                <span className="text-slate-300" aria-hidden="true">·</span>
              )}
            </span>
          ))}
        </div>

        {recentSearches.length > 0 && (
          <div className="mt-8 w-full max-w-2xl pt-5 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-medium text-slate-500 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                Recent searches
              </span>
              <button
                type="button"
                onClick={onClearRecent}
                className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
              {recentSearches.map((item) => (
                <span key={item} className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onQueryInputChange(item);
                      onExecuteSearch(item, { vertical: 'all' });
                    }}
                    className="text-slate-700 hover:text-blue-700 hover:underline cursor-pointer"
                  >
                    {item}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveRecent(item)}
                    aria-label={`Remove ${item} from recent searches`}
                    className="text-slate-300 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        {stats && (
          <div className="mt-14 pt-8 border-t border-slate-200 w-full max-w-2xl grid grid-cols-2 sm:grid-cols-4 gap-6 text-center">
            <div>
              <div className="text-xl font-bold text-slate-900 font-display">6 engines</div>
              <div className="text-xs text-slate-500 mt-0.5">Live web &amp; reference</div>
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900 font-display tabular-nums">
                {stats.totalDocs}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Local indexed pages</div>
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900 font-display tabular-nums">
                {stats.totalTerms.toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Local stems</div>
            </div>
            <div>
              <div className="text-xl font-bold text-slate-900 font-display tabular-nums">
                {stats.totalLinks}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">Graph links</div>
            </div>
          </div>
        )}
      </main>
    );
  }

  // ---------- RESULTS SCREEN ----------
  const filteredWebResults =
    webResponse?.results.filter((item) =>
      sourceFilter === 'all' ? true : item.source === sourceFilter
    ) ?? [];

  const availableSources: { key: ResultSourceKind | 'all'; label: string; count: number }[] = [];
  if (webResponse && vertical === 'all') {
    const counts = new Map<ResultSourceKind, number>();
    for (const r of webResponse.results) {
      counts.set(r.source, (counts.get(r.source) ?? 0) + 1);
    }
    if (counts.size > 1) {
      availableSources.push({ key: 'all', label: 'All sources', count: webResponse.results.length });
      const labels: Record<ResultSourceKind, string> = {
        web: 'Web',
        wikipedia: 'Wikipedia',
        news: 'News',
        github: 'GitHub',
        stackoverflow: 'Stack Overflow',
        hackernews: 'Hacker News',
        book: 'Books',
        local: 'Local',
      };
      for (const [key, count] of counts.entries()) {
        availableSources.push({ key, label: labels[key], count });
      }
    }
  }

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
      {/* Compact search input row */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-4">
        <div className="flex-1">
          <SearchBar
            value={queryInput}
            onChange={onQueryInputChange}
            onSubmit={(q) => {
              setSourceFilter('all');
              setVisibleCount(14);
              onExecuteSearch(q, { vertical, category: null });
            }}
            mode={vertical === 'local' ? 'local' : 'live'}
            variant="compact"
          />
        </div>
        <button
          type="button"
          onClick={onClearSearch}
          className="text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          Home
        </button>
      </div>

      {/* Vertical Tabs */}
      <div
        role="tablist"
        aria-label="Search verticals"
        className="flex items-center gap-5 sm:gap-6 border-b border-slate-200 overflow-x-auto"
      >
        {VERTICAL_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = vertical === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabClick(tab.id)}
              className={`relative inline-flex items-center gap-1.5 py-2.5 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              {tab.label}
              {active && (
                <span aria-hidden="true" className="absolute left-0 right-0 bottom-0 h-[2px] bg-blue-700" />
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mt-6 p-4 bg-rose-50 border border-rose-200 rounded-lg text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Loading skeleton */}
      {loading && (
        <div className="mt-8 space-y-6 animate-pulse max-w-2xl" aria-busy="true">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="space-y-2">
              <div className="h-3 bg-slate-100 rounded w-44" />
              <div className="h-5 bg-slate-100 rounded w-4/5" />
              <div className="h-4 bg-slate-100 rounded w-full" />
              <div className="h-4 bg-slate-100 rounded w-2/3" />
            </div>
          ))}
        </div>
      )}

      {/* ---------- LOCAL INDEX RESULTS ---------- */}
      {!loading && vertical === 'local' && localResponse && (
        <div className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
            <p className="text-xs text-slate-600 tabular-nums">
              <span className="font-semibold text-slate-900">{localResponse.totalMatches}</span>{' '}
              local {localResponse.totalMatches === 1 ? 'result' : 'results'} in{' '}
              <span className="font-mono">{localResponse.executionMs.toFixed(2)} ms</span>
              {localResponse.parsed.positiveTerms.length > 0 && (
                <>
                  <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                  <span className="font-mono text-slate-500">
                    stems: {localResponse.parsed.positiveTerms.join(', ')}
                  </span>
                </>
              )}
            </p>

            <div className="flex items-center gap-2">
              <label htmlFor="local-sort" className="text-xs text-slate-500">Sort by</label>
              <select
                id="local-sort"
                value={localResponse.sort}
                onChange={(e) =>
                  onExecuteSearch(localResponse.query, {
                    vertical: 'local',
                    category: localResponse.activeCategory,
                    sort: e.target.value as SortMode,
                  })
                }
                className="text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5"
              >
                <option value="relevance">Relevance (BM25 + PageRank)</option>
                <option value="bm25">BM25 Only</option>
                <option value="pagerank">PageRank Authority</option>
                <option value="newest">Most Recently Indexed</option>
              </select>
            </div>
          </div>

          {localCorrection ? (
            <div className="mb-4 text-sm leading-relaxed text-slate-700">
              <p>
                Showing results for{' '}
                <button
                  type="button"
                  onClick={() => {
                    onQueryInputChange(localCorrection.correctedQuery);
                    onExecuteSearch(localCorrection.correctedQuery, { vertical: 'local' });
                  }}
                  className="font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  {localCorrection.correctedQuery}
                </button>
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Search instead for{' '}
                <button
                  type="button"
                  onClick={() => {
                    onQueryInputChange(localCorrection.originalQuery);
                    onExecuteSearch(localCorrection.originalQuery, { vertical: 'local', raw: true });
                  }}
                  className="text-blue-700 hover:underline cursor-pointer"
                >
                  {localCorrection.originalQuery}
                </button>
              </p>
            </div>
          ) : localResponse.didYouMean ? (
            <p className="text-sm text-slate-700 mb-4">
              Did you mean{' '}
              <button
                type="button"
                onClick={() => {
                  onQueryInputChange(localResponse.didYouMean!);
                  onExecuteSearch(localResponse.didYouMean!, { vertical: 'local' });
                }}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {localResponse.didYouMean}
              </button>
              ?
            </p>
          ) : null}

          {localResponse.results.length === 0 ? (
            <div className="py-14 px-6 text-center border border-slate-200 rounded-xl bg-slate-50/60 mt-4">
              <FileText className="w-8 h-8 text-slate-300 mx-auto mb-3" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                No local indexed pages matched &ldquo;{localResponse.query}&rdquo;
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Switch to the <strong>All</strong> tab to search the live web, or crawl new pages.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => handleTabClick('all')}
                  className="px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer"
                >
                  Search the live web
                </button>
                <button
                  type="button"
                  onClick={onJumpToCrawler}
                  className="px-4 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Add page to local index
                </button>
              </div>
            </div>
          ) : (
            <ol className="divide-y divide-slate-200/80 max-w-3xl">
              {localResponse.results.map((item, idx) => {
                const isExpanded = Boolean(expandedScores[item.docId]);
                return (
                  <li key={item.docId} className="py-5 first:pt-2">
                    <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-mono text-slate-400 tabular-nums">#{idx + 1}</span>
                      <span className="text-slate-700 font-medium">{item.domain}</span>
                      <span aria-hidden="true">/</span>
                      <span className="truncate font-mono text-slate-400">
                        {item.url.replace(/^https?:\/\/[^/]+/, '') || '/'}
                      </span>
                    </div>
                    <h2 className="text-[19px] font-semibold leading-snug">
                      <button
                        type="button"
                        onClick={() => onOpenDoc(item.docId)}
                        className="text-left text-blue-800 hover:underline cursor-pointer"
                      >
                        {item.title}
                      </button>
                    </h2>
                    <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600 max-w-[68ch]">
                      {item.snippet.map((seg, sIdx) =>
                        seg.highlighted ? (
                          <mark key={sIdx} className="bg-blue-100/80 text-slate-950 font-medium rounded-sm px-0.5">
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={sIdx}>{seg.text}</span>
                        )
                      )}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                      <span>{item.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Score {item.score.totalScore.toFixed(3)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">BM25 {item.score.bm25Total.toFixed(3)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">PR {item.pageRank.toFixed(4)}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => toggleScore(item.docId)}
                        className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline cursor-pointer"
                      >
                        {isExpanded ? 'Hide score math' : 'Inspect score'}
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {isExpanded && <LocalScoreBreakdown item={item} />}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}

      {/* ---------- LIVE WEB / VERTICAL RESULTS ---------- */}
      {!loading && vertical !== 'local' && webResponse && (
        <div className="mt-5 space-y-6">
          {/* Summary line */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 tabular-nums">
              <span className="font-semibold text-slate-800">{webResponse.totalResults}</span>{' '}
              {vertical === 'images' ? 'images' : 'results'} in{' '}
              <span className="font-mono">{webResponse.executionMs.toFixed(0)} ms</span>
              {webResponse.sourcesQueried.length > 0 && (
                <>
                  <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                  <span>Sources: {webResponse.sourcesQueried.join(', ')}</span>
                </>
              )}
              {webResponse.cached && (
                <>
                  <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                  <span>cached</span>
                </>
              )}
            </p>
          </div>

          {/* Spelling auto-correction / Did you mean banner */}
          {webResponse.autoCorrected && webResponse.correctedQuery && webResponse.originalQuery ? (
            <div className="text-sm leading-relaxed text-slate-700">
              <p>
                Showing results for{' '}
                <button
                  type="button"
                  onClick={() => {
                    onQueryInputChange(webResponse.correctedQuery!);
                    onExecuteSearch(webResponse.correctedQuery!, { vertical });
                  }}
                  className="font-semibold text-slate-900 hover:text-blue-700 hover:underline cursor-pointer"
                >
                  {webResponse.correctedQuery}
                </button>
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Search instead for{' '}
                <button
                  type="button"
                  onClick={() => {
                    onQueryInputChange(webResponse.originalQuery!);
                    onExecuteSearch(webResponse.originalQuery!, { vertical, raw: true });
                  }}
                  className="text-blue-700 hover:underline cursor-pointer"
                >
                  {webResponse.originalQuery}
                </button>
              </p>
            </div>
          ) : webResponse.didYouMean && filteredWebResults.length > 0 ? (
            <p className="text-sm text-slate-700">
              Did you mean{' '}
              <button
                type="button"
                onClick={() => {
                  onQueryInputChange(webResponse.didYouMean!);
                  onExecuteSearch(webResponse.didYouMean!, { vertical });
                }}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                {webResponse.didYouMean}
              </button>
              ?
            </p>
          ) : null}

          {/* Instant Answer Cards */}
          {(webResponse.calculatorCard ||
            webResponse.unitCard ||
            webResponse.weatherCard ||
            webResponse.dictionaryCard) && (
            <div className="max-w-3xl space-y-4">
              {webResponse.calculatorCard && (
                <CalculatorCard
                  expression={webResponse.calculatorCard.expression}
                  result={webResponse.calculatorCard.result}
                />
              )}
              {webResponse.unitCard && <UnitConverterCard {...webResponse.unitCard} />}
              {webResponse.weatherCard && <WeatherCard data={webResponse.weatherCard} />}
              {webResponse.dictionaryCard && <DictionaryCard data={webResponse.dictionaryCard} />}
            </div>
          )}

          {/* Images Tab */}
          {vertical === 'images' ? (
            webResponse.images.length === 0 ? (
              <div className="py-14 text-center border border-slate-200 rounded-xl bg-slate-50">
                <p className="text-sm text-slate-600">
                  No images found for &ldquo;{webResponse.query}&rdquo;. Try a broader keyword.
                </p>
              </div>
            ) : (
              <ImagesGrid images={webResponse.images} />
            )
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Main results column */}
              <div className={webResponse.knowledgePanel && vertical === 'all' ? 'lg:col-span-8' : 'lg:col-span-9'}>
                {/* Source filter tabs when multiple sources present */}
                {availableSources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit mb-5">
                    {availableSources.map((src) => (
                      <button
                        key={src.key}
                        type="button"
                        onClick={() => setSourceFilter(src.key)}
                        className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                          sourceFilter === src.key
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {src.label} ({src.count})
                      </button>
                    ))}
                  </div>
                )}

                {filteredWebResults.length === 0 ? (
                  <div className="py-14 px-6 text-center border border-slate-200 rounded-xl bg-slate-50/60">
                    <Globe className="w-8 h-8 text-slate-300 mx-auto mb-3" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-slate-900">
                      No results matched &ldquo;{webResponse.query}&rdquo;
                    </h2>
                    {webResponse.didYouMean && (
                      <p className="text-sm text-slate-600 mt-2">
                        Did you mean{' '}
                        <button
                          type="button"
                          onClick={() => {
                            onQueryInputChange(webResponse.didYouMean!);
                            onExecuteSearch(webResponse.didYouMean!, { vertical });
                          }}
                          className="font-semibold text-blue-700 hover:underline cursor-pointer"
                        >
                          {webResponse.didYouMean}
                        </button>
                        ?
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-2">
                      Try simpler keywords or switch to another search tab above.
                    </p>
                  </div>
                ) : (
                  <>
                    <ol className="divide-y divide-slate-200/80">
                      {filteredWebResults.slice(0, visibleCount).map((item) => {
                        const isExpanded = Boolean(expandedScores[item.id]);
                        const saveState = savedIds[item.id];
                        const relTime = formatRelativeTime(item.publishedAt);
                        return (
                          <li key={item.id} className="py-5 first:pt-1">
                            <div className="flex items-start gap-4">
                              <div className="flex-1 min-w-0">
                                {/* Breadcrumb row */}
                                <div className="flex items-center gap-2 text-xs text-slate-500 mb-1.5">
                                  <DomainMonogram domain={item.domain} />
                                  <span className="font-medium text-slate-800 truncate">{item.domain}</span>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <span className="whitespace-nowrap">{item.sourceLabel}</span>
                                  {relTime && (
                                    <>
                                      <span className="text-slate-300" aria-hidden="true">·</span>
                                      <span className="whitespace-nowrap tabular-nums">{relTime}</span>
                                    </>
                                  )}
                                </div>

                                {/* Title */}
                                <h2 className="text-[19px] font-semibold leading-snug tracking-[-0.01em]">
                                  {item.source === 'local' && item.localDocId ? (
                                    <button
                                      type="button"
                                      onClick={() => onOpenDoc(item.localDocId!)}
                                      className="text-left text-blue-800 hover:underline cursor-pointer"
                                    >
                                      {item.title}
                                    </button>
                                  ) : isSafeHttpUrl(item.url) ? (
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-blue-800 hover:underline inline-flex items-baseline gap-1.5"
                                    >
                                      <span>{item.title}</span>
                                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0 translate-y-0.5" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span className="text-slate-900">{item.title}</span>
                                  )}
                                </h2>

                                {/* Snippet */}
                                <p className="mt-1.5 text-[14.5px] leading-relaxed text-slate-600 max-w-[68ch]">
                                  {item.snippet}
                                </p>

                                {/* Unboxed metadata + actions */}
                                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
                                  {item.meta?.stars !== undefined && (
                                    <span className="inline-flex items-center gap-1">
                                      <Star className="w-3 h-3 text-slate-400" aria-hidden="true" />
                                      {item.meta.stars.toLocaleString()} stars
                                    </span>
                                  )}
                                  {item.meta?.language && <span>{item.meta.language}</span>}
                                  {item.meta?.year && <span>{item.meta.year}</span>}
                                  {item.meta?.score !== undefined && (
                                    <span>{item.meta.score} points</span>
                                  )}
                                  {item.meta?.comments !== undefined && (
                                    <span>{item.meta.comments} replies</span>
                                  )}
                                  <span className="font-mono">
                                    Rank {item.ranking.totalScore.toFixed(2)}
                                  </span>
                                  <span className="text-slate-300" aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleScore(item.id)}
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium cursor-pointer"
                                  >
                                    {isExpanded ? 'Hide score' : 'Inspect score'}
                                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  </button>

                                  {item.source !== 'local' && (
                                    <>
                                      <span className="text-slate-300" aria-hidden="true">·</span>
                                      <button
                                        type="button"
                                        onClick={() => handleSaveToLocalIndex(item)}
                                        disabled={saveState === 'saving' || saveState === 'saved'}
                                        className={`inline-flex items-center gap-1 font-medium cursor-pointer disabled:cursor-default ${
                                          saveState === 'saved'
                                            ? 'text-emerald-700'
                                            : 'text-slate-600 hover:text-slate-900'
                                        }`}
                                      >
                                        {saveState === 'saved' ? (
                                          <>
                                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                            Saved to index
                                          </>
                                        ) : (
                                          <>
                                            <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                                            {saveState === 'saving' ? 'Saving…' : 'Save to index'}
                                          </>
                                        )}
                                      </button>
                                    </>
                                  )}
                                </div>

                                {isExpanded && <UnifiedScorePanel item={item} />}
                              </div>

                              {/* Optional Book Cover or Wikipedia Thumbnail */}
                              {item.thumbnailUrl && isSafeHttpUrl(item.thumbnailUrl) && (
                                <img
                                  src={item.thumbnailUrl}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                  className={`shrink-0 rounded-lg border border-slate-200 object-cover bg-slate-100 hidden sm:block ${
                                    item.source === 'book' ? 'w-16 h-24' : 'w-24 h-20'
                                  }`}
                                />
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ol>

                    {filteredWebResults.length > visibleCount && (
                      <div className="pt-4">
                        <button
                          type="button"
                          onClick={() => setVisibleCount((prev) => prev + 14)}
                          className="px-5 py-2 text-xs font-medium bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg cursor-pointer"
                        >
                          Show more results ({filteredWebResults.length - visibleCount} remaining)
                        </button>
                      </div>
                    )}
                  </>
                )}

                {/* Related Searches */}
                {webResponse.relatedQueries.length > 0 && (
                  <section className="mt-10 pt-6 border-t border-slate-200">
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">Related searches</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {webResponse.relatedQueries.map((rq) => (
                        <button
                          key={rq}
                          type="button"
                          onClick={() => {
                            onQueryInputChange(rq);
                            onExecuteSearch(rq, { vertical });
                          }}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 text-left text-sm text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                        >
                          <span className="truncate">{rq}</span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                        </button>
                      ))}
                    </div>
                  </section>
                )}
              </div>

              {/* Right Rail Knowledge Panel */}
              {webResponse.knowledgePanel && vertical === 'all' && (
                <div className="lg:col-span-4 lg:sticky lg:top-6">
                  <KnowledgePanelCard
                    panel={webResponse.knowledgePanel}
                    onSearchRelated={(topic) => {
                      onQueryInputChange(topic);
                      onExecuteSearch(topic, { vertical: 'all' });
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
