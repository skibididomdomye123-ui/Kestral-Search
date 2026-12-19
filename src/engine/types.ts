export type DocumentSource = 'seed' | 'crawled' | 'custom';

export interface SearchDocument {
  id: string;
  url: string;
  domain: string;
  title: string;
  headings: string[];
  body: string;
  summary: string;
  category: string;
  outlinks: string[];
  source: DocumentSource;
  indexedAt: string;
}

export interface TokenTrace {
  raw: string;
  normalized: string;
  stem: string;
  position: number;
  start: number;
  end: number;
  isStopword: boolean;
}

export type FieldName = 'title' | 'headings' | 'body' | 'url';

export interface Posting {
  docId: string;
  tf: number;
  positions: number[]; // body positions for exact phrase matching
  fieldCounts: Record<FieldName, number>;
}

export interface IndexTermEntry {
  term: string;
  sampleForms: string[];
  df: number;
  totalTf: number;
  idf: number;
  postings: Posting[];
}

export type QueryNode =
  | { type: 'term'; raw: string; value: string; field?: 'title' | 'body' }
  | { type: 'phrase'; raw: string; terms: string[]; field?: 'title' | 'body' }
  | { type: 'filter'; key: 'site' | 'category'; value: string }
  | { type: 'not'; operand: QueryNode }
  | { type: 'and'; left: QueryNode; right: QueryNode }
  | { type: 'or'; left: QueryNode; right: QueryNode };

export interface ParsedQuery {
  raw: string;
  ast: QueryNode | null;
  positiveTerms: string[];
  rawPositiveTerms: string[];
  phrases: string[][];
  excludedTerms: string[];
  siteFilters: string[];
  categoryFilters: string[];
  titleTerms: string[];
  warnings: string[];
}

export interface RankConfig {
  k1: number;
  b: number;
  titleBoost: number;
  headingBoost: number;
  urlBoost: number;
  phraseBoost: number;
  pageRankWeight: number;
  dampingFactor: number;
}

export const DEFAULT_RANK_CONFIG: RankConfig = {
  k1: 1.5,
  b: 0.75,
  titleBoost: 2.8,
  headingBoost: 1.6,
  urlBoost: 1.3,
  phraseBoost: 2.2,
  pageRankWeight: 18,
  dampingFactor: 0.85,
};

export interface TermScoreDetail {
  term: string;
  rawTerm: string;
  tf: number;
  weightedTf: number;
  df: number;
  idf: number;
  bm25: number;
  fieldHits: Record<FieldName, number>;
}

export interface ScoreBreakdown {
  bm25Total: number;
  phraseBonus: number;
  pageRankRaw: number;
  pageRankContribution: number;
  totalScore: number;
  docLength: number;
  avgDocLength: number;
  lengthNorm: number;
  termDetails: TermScoreDetail[];
  matchedPhrases: string[];
}

export interface SnippetSegment {
  text: string;
  highlighted: boolean;
}

export interface SearchResultItem {
  docId: string;
  url: string;
  domain: string;
  title: string;
  category: string;
  source: DocumentSource;
  indexedAt: string;
  wordCount: number;
  inlinksCount: number;
  outlinksCount: number;
  pageRank: number;
  snippet: SnippetSegment[];
  score: ScoreBreakdown;
}

export type SortMode = 'relevance' | 'pagerank' | 'bm25' | 'newest';

export interface SearchResponse {
  query: string;
  parsed: ParsedQuery;
  executionMs: number;
  totalMatches: number;
  results: SearchResultItem[];
  didYouMean: string | null;
  categories: { name: string; count: number }[];
  activeCategory: string | null;
  sort: SortMode;
  rankConfig: RankConfig;
}

export interface PageRankIteration {
  iteration: number;
  delta: number;
}

export interface PageRankResult {
  scores: Map<string, number>;
  iterations: PageRankIteration[];
  converged: boolean;
  dampingFactor: number;
  inlinks: Map<string, string[]>;
  outlinks: Map<string, string[]>;
}

export interface CorpusStats {
  totalDocs: number;
  totalTerms: number;
  totalPostings: number;
  totalLinks: number;
  totalWords: number;
  avgDocLength: number;
  categories: { name: string; count: number }[];
  topTerms: { term: string; sampleForm: string; df: number; totalTf: number; idf: number }[];
  lastIndexedAt: string;
  pageRankIterations: number;
  pageRankConverged: boolean;
}

export interface LinkGraphData {
  nodes: {
    id: string;
    title: string;
    domain: string;
    category: string;
    pageRank: number;
    inlinks: number;
    outlinks: number;
    source: DocumentSource;
  }[];
  edges: { source: string; target: string }[];
  iterations: PageRankIteration[];
  dampingFactor: number;
  converged: boolean;
}

export interface DocumentDetail extends SearchDocument {
  wordCount: number;
  pageRank: number;
  inlinkDocs: { id: string; title: string; domain: string; url: string }[];
  outlinkDocs: { id: string; title: string; domain: string; url: string }[];
  topTerms: { term: string; sampleForm: string; tf: number }[];
}

export interface CrawlPageOutcome {
  url: string;
  status: 'indexed' | 'updated' | 'skipped' | 'error';
  title?: string;
  wordCount?: number;
  linksFound?: number;
  message?: string;
}

export interface CrawlResponse {
  seedUrl: string;
  pagesAttempted: number;
  pagesIndexed: number;
  pagesUpdated: number;
  durationMs: number;
  outcomes: CrawlPageOutcome[];
  stats: CorpusStats;
}
