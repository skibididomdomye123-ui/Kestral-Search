import type {
  CorpusStats,
  CrawlResponse,
  DocumentDetail,
  DocumentSource,
  IndexTermEntry,
  LinkGraphData,
  Posting,
  RankConfig,
  SearchResponse,
  SortMode,
  TokenTrace,
} from './engine/types';
import type { SearchVertical, UnifiedSearchResponse } from './engine/metaParser';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export interface DocumentSummary {
  id: string;
  url: string;
  domain: string;
  title: string;
  category: string;
  source: DocumentSource;
  wordCount: number;
  inlinks: number;
  outlinks: number;
  pageRank: number;
  indexedAt: string;
}

export function fetchStats(): Promise<CorpusStats> {
  return requestJson<CorpusStats>('/api/stats');
}

export function fetchConfig(): Promise<RankConfig> {
  return requestJson<RankConfig>('/api/config');
}

export function saveConfig(partial: Partial<RankConfig>): Promise<{ config: RankConfig; stats: CorpusStats }> {
  return requestJson('/api/config', {
    method: 'POST',
    body: JSON.stringify(partial),
  });
}

export function unifiedWebSearch(
  query: string,
  vertical: SearchVertical = 'all',
  options: { raw?: boolean } = {}
): Promise<UnifiedSearchResponse> {
  const params = new URLSearchParams();
  params.set('q', query);
  params.set('vertical', vertical);
  if (options.raw) params.set('raw', '1');
  return requestJson<UnifiedSearchResponse>(`/api/web-search?${params.toString()}`);
}

export function searchCorpus(
  query: string,
  options: {
    category?: string | null;
    sort?: SortMode;
    configOverride?: Partial<RankConfig>;
    limit?: number;
  } = {}
): Promise<SearchResponse> {
  const params = new URLSearchParams();
  params.set('q', query);
  if (options.category && options.category !== 'All') params.set('category', options.category);
  if (options.sort) params.set('sort', options.sort);
  if (options.limit) params.set('limit', String(options.limit));
  if (options.configOverride) {
    for (const [key, val] of Object.entries(options.configOverride)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        params.set(key, String(val));
      }
    }
  }
  return requestJson<SearchResponse>(`/api/search?${params.toString()}`);
}

export function fetchSuggestions(
  prefix: string,
  mode: 'live' | 'local' = 'live'
): Promise<{ query: string; suggestions: string[] }> {
  return requestJson(
    `/api/suggest?q=${encodeURIComponent(prefix)}&mode=${mode}&limit=7`
  );
}

export function fetchIndexTerms(
  filter = '',
  limit = 60
): Promise<{ terms: Omit<IndexTermEntry, 'postings'>[]; total: number }> {
  const params = new URLSearchParams();
  if (filter.trim()) params.set('filter', filter.trim());
  params.set('limit', String(limit));
  return requestJson(`/api/index/terms?${params.toString()}`);
}

export interface EnrichedPostingResponse extends IndexTermEntry {
  enrichedPostings: (Posting & { title: string; domain: string; url: string; category: string })[];
}

export function fetchPostingList(term: string): Promise<EnrichedPostingResponse> {
  return requestJson(`/api/index/postings?term=${encodeURIComponent(term)}`);
}

export function fetchTokenTrace(text: string): Promise<{ text: string; tokens: TokenTrace[] }> {
  return requestJson(`/api/index/tokenize?text=${encodeURIComponent(text)}`);
}

export function fetchDocuments(): Promise<{ documents: DocumentSummary[]; stats: CorpusStats }> {
  return requestJson('/api/documents');
}

export function fetchDocumentDetail(id: string): Promise<DocumentDetail> {
  return requestJson(`/api/documents/${encodeURIComponent(id)}`);
}

export function addDocument(payload: {
  title: string;
  url: string;
  category: string;
  headings: string[];
  body: string;
  outlinks: string[];
}): Promise<{ status: 'indexed' | 'updated'; document: DocumentDetail; stats: CorpusStats }> {
  return requestJson('/api/documents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteDocument(id: string): Promise<{ deleted: boolean; id: string; stats: CorpusStats }> {
  return requestJson(`/api/documents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function runCrawl(payload: {
  url: string;
  maxPages: number;
  maxDepth: number;
  sameDomainOnly: boolean;
  category: string;
}): Promise<CrawlResponse> {
  return requestJson('/api/crawl', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchLinkGraph(): Promise<LinkGraphData> {
  return requestJson<LinkGraphData>('/api/graph');
}

export function resetCorpus(): Promise<{ reset: boolean; stats: CorpusStats; config: RankConfig }> {
  return requestJson('/api/reset', { method: 'POST' });
}
