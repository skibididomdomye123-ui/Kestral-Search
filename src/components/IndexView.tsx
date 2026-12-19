import { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import {
  fetchIndexTerms,
  fetchPostingList,
  fetchTokenTrace,
  type EnrichedPostingResponse,
} from '../api';
import type { CorpusStats, IndexTermEntry, TokenTrace } from '../engine/types';

interface IndexViewProps {
  stats: CorpusStats | null;
  onOpenDoc: (id: string) => void;
  onSearchTerm: (term: string) => void;
}

export function IndexView({ stats, onOpenDoc, onSearchTerm }: IndexViewProps) {
  const [filter, setFilter] = useState('');
  const [terms, setTerms] = useState<Omit<IndexTermEntry, 'postings'>[]>([]);
  const [totalTerms, setTotalTerms] = useState(0);
  const [loadingTerms, setLoadingTerms] = useState(true);

  const [selectedTerm, setSelectedTerm] = useState<string>('index');
  const [postingData, setPostingData] = useState<EnrichedPostingResponse | null>(null);
  const [loadingPostings, setLoadingPostings] = useState(false);

  // Live tokenizer / Porter stemmer sandbox
  const [sandboxText, setSandboxText] = useState(
    'Searching inverted indexes ranks relevant documents quickly using stemming!'
  );
  const [traces, setTraces] = useState<TokenTrace[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoadingTerms(true);
    const timer = setTimeout(() => {
      fetchIndexTerms(filter, 60)
        .then((res) => {
          if (cancelled) return;
          setTerms(res.terms);
          setTotalTerms(res.total);
        })
        .catch(() => {
          if (!cancelled) setTerms([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingTerms(false);
        });
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filter]);

  useEffect(() => {
    if (!selectedTerm) return;
    let cancelled = false;
    setLoadingPostings(true);
    fetchPostingList(selectedTerm)
      .then((res) => {
        if (!cancelled) setPostingData(res);
      })
      .catch(() => {
        if (!cancelled) setPostingData(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPostings(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTerm]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      fetchTokenTrace(sandboxText)
        .then((res) => {
          if (!cancelled) setTraces(res.tokens);
        })
        .catch(() => {
          if (!cancelled) setTraces([]);
        });
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sandboxText]);

  const topMaxTf = stats && stats.topTerms.length > 0 ? stats.topTerms[0].totalTf : 1;

  return (
    <main className="max-w-5xl mx-auto px-6 py-10 space-y-10">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-3xl font-bold tracking-[-0.02em] text-slate-900">
          Inverted Index Explorer
        </h1>
        <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
          Inspect the dictionary of Porter-stemmed terms, their document frequencies, inverse
          document weights (IDF), and exact positional posting lists.
        </p>
        {stats && (
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 tabular-nums">
            <span>
              <strong className="text-slate-900 font-mono">{stats.totalTerms.toLocaleString()}</strong>{' '}
              unique stems
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900 font-mono">{stats.totalPostings.toLocaleString()}</strong>{' '}
              posting entries
            </span>
            <span aria-hidden="true">·</span>
            <span>
              <strong className="text-slate-900 font-mono">{stats.totalWords.toLocaleString()}</strong>{' '}
              total tokens
            </span>
            <span aria-hidden="true">·</span>
            <span>
              avg doc length{' '}
              <strong className="text-slate-900 font-mono">{stats.avgDocLength}</strong> tokens
            </span>
          </div>
        )}
      </div>

      {/* Dictionary + Posting list split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="p-3 border-b border-slate-200 bg-slate-50">
            <label htmlFor="dict-filter" className="sr-only">
              Filter term dictionary
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                id="dict-filter"
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter dictionary terms…"
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
              <span>{totalTerms} matching stems</span>
              <span>DF / IDF</span>
            </div>
          </div>

          <ul className="max-h-[420px] overflow-y-auto divide-y divide-slate-100" role="listbox" aria-label="Indexed term dictionary">
            {loadingTerms ? (
              <li className="p-4 text-xs text-slate-400 text-center">Loading terms…</li>
            ) : terms.length === 0 ? (
              <li className="p-4 text-xs text-slate-500 text-center">No stems match &ldquo;{filter}&rdquo;.</li>
            ) : (
              terms.map((t) => {
                const active = selectedTerm === t.term;
                return (
                  <li key={t.term} role="option" aria-selected={active}>
                    <button
                      type="button"
                      onClick={() => setSelectedTerm(t.term)}
                      className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-blue-50 text-blue-900 font-medium'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-mono">{t.term}</span>
                        {t.sampleForms[0] && t.sampleForms[0] !== t.term && (
                          <span className="text-slate-400 ml-1.5 font-sans">
                            {t.sampleForms[0]}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
                        {t.df} · {t.idf.toFixed(2)}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>

        <div className="lg:col-span-8 border border-slate-200 rounded-xl bg-white p-6">
          {loadingPostings && (
            <div className="py-10 text-center text-xs text-slate-400">Loading posting list…</div>
          )}

          {!loadingPostings && !postingData && (
            <div className="py-10 text-center text-sm text-slate-500">
              Select a term from the dictionary to inspect its posting list.
            </div>
          )}

          {!loadingPostings && postingData && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-xl font-bold font-mono text-slate-900">
                    {postingData.term}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Surface forms:{' '}
                    <span className="text-slate-700">
                      {postingData.sampleForms.join(', ') || postingData.term}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-4 text-xs tabular-nums">
                  <div className="text-right">
                    <div className="text-slate-400">DF</div>
                    <div className="font-mono font-semibold text-slate-900">{postingData.df}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-400">Total TF</div>
                    <div className="font-mono font-semibold text-slate-900">{postingData.totalTf}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-slate-400">IDF</div>
                    <div className="font-mono font-semibold text-blue-700">
                      {postingData.idf.toFixed(4)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSearchTerm(postingData.sampleForms[0] || postingData.term)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg whitespace-nowrap cursor-pointer"
                  >
                    Search
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Document</th>
                      <th className="py-2 px-2 font-medium text-right">TF</th>
                      <th className="py-2 px-2 font-medium">Field counts</th>
                      <th className="py-2 pl-3 font-medium">Body positions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {postingData.enrichedPostings.map((p) => (
                      <tr key={p.docId} className="border-b border-slate-100 last:border-0">
                        <td className="py-2.5 pr-3 max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => onOpenDoc(p.docId)}
                            className="text-left font-medium text-blue-800 hover:underline block truncate max-w-full cursor-pointer"
                          >
                            {p.title}
                          </button>
                          <span className="font-mono text-[11px] text-slate-400">{p.domain}</span>
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-medium tabular-nums text-slate-900">
                          {p.tf}
                        </td>
                        <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          T:{p.fieldCounts.title} H:{p.fieldCounts.headings} B:{p.fieldCounts.body} U:{p.fieldCounts.url}
                        </td>
                        <td className="py-2.5 pl-3 font-mono text-[11px] text-slate-500 tabular-nums">
                          {p.positions.length > 0
                            ? `[${p.positions.slice(0, 10).join(', ')}${p.positions.length > 10 ? ', …' : ''}]`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Live Tokenizer & Porter Stemmer Sandbox */}
      <section className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Tokenizer &amp; Porter Stemmer Pipeline
          </h2>
          <p className="text-xs text-slate-600 mt-1">
            Type any text below to watch normalization, stopword removal, positional indexing, and
            suffix stripping run in real time.
          </p>
        </div>

        <label htmlFor="tokenizer-input" className="sr-only">
          Sample text to tokenize and stem
        </label>
        <input
          id="tokenizer-input"
          type="text"
          value={sandboxText}
          onChange={(e) => setSandboxText(e.target.value)}
          placeholder="Type a phrase to inspect tokens and stems…"
          className="w-full bg-white border border-slate-300 rounded-lg px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-blue-600"
        />

        <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 px-3 font-medium">Pos</th>
                <th className="py-2 px-3 font-medium">Raw token</th>
                <th className="py-2 px-3 font-medium">Normalized</th>
                <th className="py-2 px-3 font-medium">Stopword</th>
                <th className="py-2 px-3 font-medium">Porter stem</th>
              </tr>
            </thead>
            <tbody>
              {traces.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-5 text-center text-slate-400">
                    Enter text above to see token output.
                  </td>
                </tr>
              ) : (
                traces.map((tr) => (
                  <tr
                    key={`${tr.position}-${tr.start}`}
                    className={`border-b border-slate-100 last:border-0 ${
                      tr.isStopword ? 'text-slate-400 bg-slate-50/50' : 'text-slate-800'
                    }`}
                  >
                    <td className="py-1.5 px-3 font-mono tabular-nums">{tr.position}</td>
                    <td className="py-1.5 px-3 font-mono">{tr.raw}</td>
                    <td className="py-1.5 px-3 font-mono">{tr.normalized}</td>
                    <td className="py-1.5 px-3">{tr.isStopword ? 'Removed' : 'Kept'}</td>
                    <td className="py-1.5 px-3 font-mono font-medium text-blue-800">
                      {tr.isStopword ? '—' : tr.stem}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Top Terms Frequency Chart */}
      {stats && stats.topTerms.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">
            Highest-frequency stems across corpus
          </h2>
          <div className="space-y-2.5 border border-slate-200 rounded-xl bg-white p-6">
            {stats.topTerms.map((t) => {
              const pct = Math.max(4, Math.round((t.totalTf / topMaxTf) * 100));
              return (
                <button
                  key={t.term}
                  type="button"
                  onClick={() => setSelectedTerm(t.term)}
                  className="w-full grid grid-cols-12 items-center gap-3 text-xs group cursor-pointer"
                >
                  <span className="col-span-3 sm:col-span-2 text-left font-mono text-slate-800 group-hover:text-blue-700 truncate">
                    {t.sampleForm || t.term}
                  </span>
                  <div className="col-span-6 sm:col-span-8 h-3 bg-slate-100 rounded-sm overflow-hidden">
                    <div
                      className="h-full bg-blue-700 group-hover:bg-blue-800 transition-transform origin-left"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="col-span-3 sm:col-span-2 text-right font-mono tabular-nums text-slate-500">
                    {t.totalTf} tf · {t.df} df
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </main>
  );
}
