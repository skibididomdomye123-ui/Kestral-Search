import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { fetchConfig, fetchLinkGraph, saveConfig, searchCorpus } from '../api';
import {
  DEFAULT_RANK_CONFIG,
  type CorpusStats,
  type LinkGraphData,
  type RankConfig,
  type SearchResponse,
} from '../engine/types';

interface RankingViewProps {
  onStatsUpdated: (stats: CorpusStats) => void;
  onOpenDoc: (id: string) => void;
}

export function RankingView({ onStatsUpdated, onOpenDoc }: RankingViewProps) {
  const [config, setConfig] = useState<RankConfig>(DEFAULT_RANK_CONFIG);
  const [baselineConfig] = useState<RankConfig>(DEFAULT_RANK_CONFIG);
  const [testQuery, setTestQuery] = useState('search OR index');
  const [liveRes, setLiveRes] = useState<SearchResponse | null>(null);
  const [baseRanks, setBaseRanks] = useState<Map<string, number>>(new Map());
  const [graph, setGraph] = useState<LinkGraphData | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [savingMessage, setSavingMessage] = useState<string | null>(null);
  const configLoadedRef = useRef(false);

  useEffect(() => {
    Promise.all([fetchConfig(), fetchLinkGraph()])
      .then(([cfg, g]) => {
        setConfig(cfg);
        setGraph(g);
        if (g.nodes.length > 0) setSelectedNodeId(g.nodes[0].id);
        configLoadedRef.current = true;
      })
      .catch(() => {
        configLoadedRef.current = true;
      });
  }, []);

  // Fetch baseline ranking once per query change
  useEffect(() => {
    let cancelled = false;
    searchCorpus(testQuery, { configOverride: baselineConfig, limit: 12 })
      .then((res) => {
        if (cancelled) return;
        const map = new Map<string, number>();
        res.results.forEach((r, idx) => map.set(r.docId, idx + 1));
        setBaseRanks(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [testQuery, baselineConfig]);

  // Fetch live tuned ranking whenever query or config sliders move
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      searchCorpus(testQuery, { configOverride: config, limit: 12 })
        .then((res) => {
          if (!cancelled) setLiveRes(res);
        })
        .catch(() => {});
    }, 80);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [testQuery, config]);

  async function handlePersistConfig() {
    setSavingMessage(null);
    try {
      const res = await saveConfig(config);
      setConfig(res.config);
      onStatsUpdated(res.stats);
      const refreshedGraph = await fetchLinkGraph();
      setGraph(refreshedGraph);
      setSavingMessage('Applied globally to Search and PageRank.');
      setTimeout(() => setSavingMessage(null), 3000);
    } catch (err) {
      setSavingMessage(err instanceof Error ? err.message : 'Failed to save config.');
    }
  }

  function handleResetDefaults() {
    setConfig({ ...DEFAULT_RANK_CONFIG });
    saveConfig(DEFAULT_RANK_CONFIG)
      .then(async (res) => {
        onStatsUpdated(res.stats);
        setGraph(await fetchLinkGraph());
        setSavingMessage('Reset to default BM25 + PageRank weights.');
        setTimeout(() => setSavingMessage(null), 2500);
      })
      .catch(() => {});
  }

  // Deterministic clean elliptical graph layout for top 20 nodes by PageRank
  const layout = useMemo(() => {
    if (!graph) return { nodes: [], edges: [], nodeById: new Map<string, { x: number; y: number }>() };
    const topNodes = graph.nodes.slice(0, 20);
    const maxPr = Math.max(...topNodes.map((n) => n.pageRank), 0.001);
    const minPr = Math.min(...topNodes.map((n) => n.pageRank), 0);
    const idSet = new Set(topNodes.map((n) => n.id));
    const cx = 380;
    const cy = 235;

    const positioned = topNodes.map((node, i) => {
      // Place highest-authority nodes on an inner ellipse, others on a spacious outer ellipse
      const isInner = i < 6;
      const ringIndex = isInner ? i : i - 6;
      const ringCount = isInner ? Math.min(6, topNodes.length) : Math.max(1, topNodes.length - 6);
      const rx = isInner ? 112 : 272;
      const ry = isInner ? 78 : 184;
      const angle = (ringIndex / ringCount) * Math.PI * 2 - Math.PI / 2;
      const normPr = maxPr > minPr ? (node.pageRank - minPr) / (maxPr - minPr) : 0.5;
      return {
        ...node,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
        r: 7 + normPr * 11,
      };
    });

    const nodeById = new Map(positioned.map((n) => [n.id, { x: n.x, y: n.y }]));
    const visibleEdges = graph.edges.filter((e) => idSet.has(e.source) && idSet.has(e.target));
    return { nodes: positioned, edges: visibleEdges, nodeById };
  }, [graph]);

  const selectedNode = graph?.nodes.find((n) => n.id === selectedNodeId) ?? null;

  // Convergence SVG polyline path
  const convergencePath = useMemo(() => {
    if (!graph || graph.iterations.length === 0) return '';
    const w = 300;
    const h = 92;
    const maxDelta = Math.max(...graph.iterations.map((it) => it.delta), 1e-6);
    const pts = graph.iterations.map((it, idx) => {
      const x = graph.iterations.length === 1 ? w / 2 : (idx / (graph.iterations.length - 1)) * w;
      const y = h - Math.min(1, it.delta / maxDelta) * (h - 12) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return pts.join(' ');
  }, [graph]);

  const sliders: {
    key: keyof RankConfig;
    label: string;
    hint: string;
    min: number;
    max: number;
    step: number;
    format: (v: number) => string;
  }[] = [
    {
      key: 'k1',
      label: 'BM25 k1 (TF saturation)',
      hint: 'Higher values let repeated terms boost scores longer.',
      min: 0.2,
      max: 3.0,
      step: 0.1,
      format: (v) => v.toFixed(1),
    },
    {
      key: 'b',
      label: 'BM25 b (length norm)',
      hint: '0 ignores length; 1 strongly penalizes long documents.',
      min: 0,
      max: 1,
      step: 0.05,
      format: (v) => v.toFixed(2),
    },
    {
      key: 'titleBoost',
      label: 'Title field boost',
      hint: 'Multiplier for query matches inside document titles.',
      min: 0,
      max: 6,
      step: 0.2,
      format: (v) => `${v.toFixed(1)}×`,
    },
    {
      key: 'phraseBoost',
      label: 'Exact phrase bonus',
      hint: 'Flat score bonus added for quoted adjacent matches.',
      min: 0,
      max: 6,
      step: 0.2,
      format: (v) => `+${v.toFixed(1)}`,
    },
    {
      key: 'pageRankWeight',
      label: 'PageRank weight',
      hint: 'Blends link-graph authority into final relevance order.',
      min: 0,
      max: 60,
      step: 2,
      format: (v) => v.toFixed(0),
    },
    {
      key: 'dampingFactor',
      label: 'PageRank damping (d)',
      hint: 'Probability the random surfer follows a link vs teleporting.',
      min: 0.5,
      max: 0.95,
      step: 0.05,
      format: (v) => v.toFixed(2),
    },
  ];

  return (
    <main className="max-w-5xl mx-auto px-6 py-10 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold tracking-[-0.02em] text-slate-900">
            Ranking Lab &amp; Link Graph
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl">
            Tune Okapi BM25 parameters and PageRank authority weights in real time to see how
            relevance scores and document order shift.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Defaults
          </button>
          <button
            type="button"
            onClick={handlePersistConfig}
            className="px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg whitespace-nowrap cursor-pointer"
          >
            Apply to Search
          </button>
        </div>
      </div>

      {savingMessage && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-900">
          {savingMessage}
        </div>
      )}

      {/* Tuning sliders + live comparison */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">Scoring parameters</h2>
          <div className="space-y-4">
            {sliders.map((s) => (
              <div key={s.key}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <label htmlFor={`slider-${s.key}`} className="font-medium text-slate-800">
                    {s.label}
                  </label>
                  <span className="font-mono font-semibold text-blue-700 tabular-nums">
                    {s.format(config[s.key])}
                  </span>
                </div>
                <input
                  id={`slider-${s.key}`}
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={config[s.key]}
                  onChange={(e) =>
                    setConfig((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))
                  }
                  className="engine-slider"
                />
                <p className="text-[11px] text-slate-500 mt-0.5">{s.hint}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 border border-slate-200 rounded-xl bg-white p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live test query</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500">
                {['search OR index', 'ranking OR pagerank', 'cache OR hash'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTestQuery(preset)}
                    className={`font-mono hover:text-blue-700 hover:underline cursor-pointer ${
                      testQuery === preset ? 'text-blue-700 font-semibold' : ''
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs shrink-0">
              <label htmlFor="lab-query" className="sr-only">
                Test query
              </label>
              <input
                id="lab-query"
                type="text"
                value={testQuery}
                onChange={(e) => setTestQuery(e.target.value)}
                className="w-52 bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:border-blue-600 focus:bg-white"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-2 font-medium">Rank</th>
                  <th className="py-2 pr-3 font-medium">Document</th>
                  <th className="py-2 px-2 font-medium text-right">BM25</th>
                  <th className="py-2 px-2 font-medium text-right">PR Boost</th>
                  <th className="py-2 pl-2 font-medium text-right">Total</th>
                </tr>
              </thead>
              <tbody>
                {!liveRes || liveRes.results.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      No matching documents for this test query.
                    </td>
                  </tr>
                ) : (
                  liveRes.results.map((r, idx) => {
                    const currentRank = idx + 1;
                    const oldRank = baseRanks.get(r.docId);
                    const delta = oldRank ? oldRank - currentRank : 0;
                    return (
                      <tr key={r.docId} className="border-b border-slate-100 last:border-0">
                        <td className="py-2 pr-2 font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold text-slate-900">#{currentRank}</span>{' '}
                          {delta > 0 && <span className="text-emerald-700 text-[11px]">↑{delta}</span>}
                          {delta < 0 && <span className="text-rose-700 text-[11px]">↓{Math.abs(delta)}</span>}
                        </td>
                        <td className="py-2 pr-3 max-w-[230px]">
                          <button
                            type="button"
                            onClick={() => onOpenDoc(r.docId)}
                            className="text-left text-blue-800 hover:underline font-medium block truncate max-w-full cursor-pointer"
                          >
                            {r.title}
                          </button>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                          {r.score.bm25Total.toFixed(3)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700">
                          +{r.score.pageRankContribution.toFixed(3)}
                        </td>
                        <td className="py-2 pl-2 text-right font-mono font-semibold tabular-nums text-slate-900">
                          {r.score.totalScore.toFixed(3)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-slate-500">
            Arrows compare live positions against the default configuration (k1=1.5, b=0.75,
            PageRank weight=18).
          </p>
        </div>
      </section>

      {/* Interactive Link Graph + Convergence Curve */}
      {graph && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 border border-slate-200 rounded-xl bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Directed link graph (top 20 pages by PageRank)
                </h2>
                <p className="text-xs text-slate-500">
                  Select a node to highlight its incoming (blue) and outgoing (slate) hyperlinks.
                </p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {layout.edges.length} shown edges
              </span>
            </div>

            <svg
              viewBox="0 0 760 470"
              className="w-full h-auto bg-slate-50/60 border border-slate-100 rounded-lg"
              role="img"
              aria-label="Directed link graph of top 20 indexed pages sized by PageRank"
            >
              <defs>
                <marker id="arrow-in" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#1d4ed8" />
                </marker>
                <marker id="arrow-out" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
                </marker>
              </defs>

              {layout.edges.map((edge, i) => {
                const s = layout.nodeById.get(edge.source);
                const t = layout.nodeById.get(edge.target);
                if (!s || !t) return null;
                const isIncoming = selectedNodeId !== null && edge.target === selectedNodeId;
                const isOutgoing = selectedNodeId !== null && edge.source === selectedNodeId;
                const stroke = isIncoming ? '#1d4ed8' : isOutgoing ? '#475569' : '#cbd5e1';
                const opacity = selectedNodeId
                  ? isIncoming || isOutgoing
                    ? 0.9
                    : 0.16
                  : 0.45;
                const width = isIncoming || isOutgoing ? 1.8 : 1;

                // Shorten line end slightly so marker rests outside target circle
                const dx = t.x - s.x;
                const dy = t.y - s.y;
                const dist = Math.hypot(dx, dy) || 1;
                const targetNode = layout.nodes.find((n) => n.id === edge.target);
                const pad = (targetNode?.r ?? 10) + 4;
                const x2 = t.x - (dx / dist) * pad;
                const y2 = t.y - (dy / dist) * pad;

                return (
                  <line
                    key={`${edge.source}-${edge.target}-${i}`}
                    x1={s.x}
                    y1={s.y}
                    x2={x2}
                    y2={y2}
                    stroke={stroke}
                    strokeWidth={width}
                    opacity={opacity}
                    markerEnd={isIncoming ? 'url(#arrow-in)' : isOutgoing ? 'url(#arrow-out)' : undefined}
                  />
                );
              })}

              {layout.nodes.map((node) => {
                const isSelected = node.id === selectedNodeId;
                const cleanTitle = node.title.split(':')[0];
                const shortLabel = cleanTitle.length > 20 ? cleanTitle.slice(0, 18) + '…' : cleanTitle;
                return (
                  <g
                    key={node.id}
                    onClick={() => setSelectedNodeId(node.id)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={node.r}
                      fill={isSelected ? '#1d4ed8' : '#ffffff'}
                      stroke={isSelected ? '#1e3a8a' : '#334155'}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x={node.x}
                      y={node.y + node.r + 13}
                      textAnchor="middle"
                      fontSize="10"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fontWeight={isSelected ? 600 : 500}
                      fill={isSelected ? '#1e3a8a' : '#334155'}
                      stroke="#f8fafc"
                      strokeWidth="3.5"
                      strokeLinejoin="round"
                      style={{ paintOrder: 'stroke' }}
                    >
                      {shortLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="lg:col-span-4 space-y-5">
            {selectedNode && (
              <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-3">
                <div className="text-xs text-slate-500">Selected node</div>
                <h3 className="text-base font-semibold text-slate-900 leading-snug">
                  {selectedNode.title}
                </h3>
                <div className="text-xs font-mono text-slate-500">{selectedNode.domain}</div>
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs tabular-nums">
                  <div>
                    <div className="text-slate-400">PageRank</div>
                    <div className="font-mono font-semibold text-blue-700">
                      {selectedNode.pageRank.toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Inlinks</div>
                    <div className="font-mono font-semibold text-slate-900">
                      {selectedNode.inlinks}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400">Outlinks</div>
                    <div className="font-mono font-semibold text-slate-900">
                      {selectedNode.outlinks}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDoc(selectedNode.id)}
                  className="w-full py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors cursor-pointer"
                >
                  Inspect cached document
                </button>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl bg-white p-5 space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-sm font-semibold text-slate-900 whitespace-nowrap">Convergence</h3>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                  {graph.iterations.length} iters · {graph.converged ? 'converged' : 'capped'}
                </span>
              </div>
              <svg viewBox="0 0 300 96" className="w-full h-24" role="img" aria-label="PageRank convergence L1 delta curve">
                <line x1="0" y1="92" x2="300" y2="92" stroke="#e2e8f0" strokeWidth="1" />
                {convergencePath && (
                  <polyline
                    fill="none"
                    stroke="#1d4ed8"
                    strokeWidth="2"
                    points={convergencePath}
                  />
                )}
              </svg>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Damping factor d={graph.dampingFactor.toFixed(2)}. Stops when total L1 rank delta
                falls below 1e-6.
              </p>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
