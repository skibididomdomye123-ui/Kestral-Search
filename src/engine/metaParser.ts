import { decodeHtmlEntities } from './crawler';
import { normalizeUrl, safeDomainFromUrl, tokenizeForIndex } from './tokenizer';
import { editDistance } from './trie';

export type SearchVertical = 'all' | 'images' | 'news' | 'code' | 'books' | 'local';

export type ResultSourceKind =
  | 'web'
  | 'wikipedia'
  | 'news'
  | 'github'
  | 'stackoverflow'
  | 'hackernews'
  | 'book'
  | 'local';

export interface UnifiedSearchResult {
  id: string;
  url: string;
  domain: string;
  title: string;
  snippet: string;
  source: ResultSourceKind;
  sourceLabel: string;
  publishedAt?: string;
  thumbnailUrl?: string;
  meta?: {
    stars?: number;
    language?: string;
    score?: number;
    comments?: number;
    author?: string;
    year?: number;
    isAccepted?: boolean;
    publisher?: string;
    pageRank?: number;
    inlinks?: number;
  };
  ranking: {
    bm25Score: number;
    titleMatchRatio: number;
    sourceAuthority: number;
    consensusBoost: number;
    totalScore: number;
    matchedTerms: string[];
  };
  localDocId?: string;
}

export interface KnowledgePanel {
  title: string;
  subtitle?: string;
  extract: string;
  url: string;
  thumbnailUrl?: string;
  source: string;
  relatedTopics: string[];
}

export interface ImageSearchResult {
  id: string;
  title: string;
  imageUrl: string;
  thumbnailUrl: string;
  sourceUrl: string;
  width: number;
  height: number;
  domain: string;
  author?: string;
  license?: string;
}

export interface WeatherCardData {
  location: string;
  region: string;
  country: string;
  timezone: string;
  tempC: number;
  humidity: number;
  windKmh: number;
  weatherCode: number;
  condition: string;
  daily: {
    date: string;
    maxC: number;
    minC: number;
    condition: string;
    weatherCode: number;
  }[];
}

export interface DictionaryCardData {
  word: string;
  phonetic?: string;
  meanings: {
    partOfSpeech: string;
    definitions: {
      definition: string;
      example?: string;
    }[];
  }[];
}

export interface UnifiedSearchResponse {
  query: string;
  vertical: SearchVertical;
  executionMs: number;
  totalResults: number;
  results: UnifiedSearchResult[];
  images: ImageSearchResult[];
  knowledgePanel: KnowledgePanel | null;
  weatherCard: WeatherCardData | null;
  dictionaryCard: DictionaryCardData | null;
  calculatorCard: { expression: string; result: string; numericValue: number } | null;
  unitCard: {
    inputValue: number;
    fromUnit: string;
    toUnit: string;
    outputValue: number;
    formatted: string;
    category: string;
  } | null;
  relatedQueries: string[];
  sourcesQueried: string[];
  didYouMean: string | null;
  originalQuery?: string;
  correctedQuery?: string;
  autoCorrected?: boolean;
  liveIndexedCount: number;
  cached: boolean;
}

export interface RssFeedItem {
  title: string;
  link: string;
  description: string;
  pubDate?: string;
  source?: string;
}

function unwrapCdata(input: string): string {
  return input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
}

function cleanXmlText(input: string): string {
  const withoutCdata = unwrapCdata(input);
  const decodedOnce = decodeHtmlEntities(withoutCdata);
  const withoutBlocks = decodedOnce.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const withoutTags = withoutBlocks.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

function extractTag(block: string, tagName: string): string | null {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const m = re.exec(block);
  return m ? m[1] : null;
}

/**
 * Pure from-scratch RSS XML parser safe against XXE and HTML injection.
 */
export function parseRssItems(xml: string, limit = 15): RssFeedItem[] {
  const items: RssFeedItem[] = [];
  const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const rawTitle = extractTag(block, 'title');
    const rawLink = extractTag(block, 'link');
    const rawDesc = extractTag(block, 'description');
    const rawDate = extractTag(block, 'pubDate');
    const rawSource = extractTag(block, 'source');

    const title = rawTitle ? cleanXmlText(rawTitle) : '';
    const link = rawLink ? decodeHtmlEntities(unwrapCdata(rawLink)).trim() : '';
    if (!title || !link || !/^https?:\/\//i.test(link)) {
      continue;
    }

    const description = rawDesc ? cleanXmlText(rawDesc).slice(0, 320) : '';
    const pubDate = rawDate ? cleanXmlText(rawDate) : undefined;
    const source = rawSource ? cleanXmlText(rawSource) : undefined;

    items.push({ title, link, description, pubDate, source });
  }

  return items;
}

const SOURCE_AUTHORITY: Record<ResultSourceKind, number> = {
  wikipedia: 1.6,
  web: 1.35,
  local: 1.25,
  stackoverflow: 1.3,
  github: 1.2,
  news: 1.15,
  hackernews: 1.05,
  book: 1.0,
};

/**
 * Re-ranks federated multi-source results using Kestrel's own tokenizer,
 * Porter stemmer, BM25-inspired saturation scoring, title match bonus,
 * source authority, and URL consensus boost across engines.
 */
export function rankUnifiedResults(
  query: string,
  candidates: Omit<UnifiedSearchResult, 'ranking'>[],
  limit = 25
): UnifiedSearchResult[] {
  if (candidates.length === 0) return [];

  const queryTokens = tokenizeForIndex(query, { removeStopwords: true, stem: true });
  const queryStems = Array.from(new Set(queryTokens.map((t) => t.term)));
  const rawLower = query.trim().toLowerCase();

  // Deduplicate by normalized URL and count cross-source consensus
  const deduped = new Map<
    string,
    { item: Omit<UnifiedSearchResult, 'ranking'>; seenCount: number }
  >();

  for (const cand of candidates) {
    if (!/^https?:\/\//i.test(cand.url)) continue;
    const key = normalizeUrl(cand.url).toLowerCase();
    const existing = deduped.get(key);
    if (existing) {
      existing.seenCount += 1;
      // Keep the richer snippet/thumbnail if available
      if (cand.snippet.length > existing.item.snippet.length) {
        existing.item = {
          ...existing.item,
          snippet: cand.snippet,
          thumbnailUrl: existing.item.thumbnailUrl || cand.thumbnailUrl,
        };
      }
    } else {
      deduped.set(key, { item: cand, seenCount: 1 });
    }
  }

  const entries = Array.from(deduped.values());
  const nDocs = entries.length;

  // Compute DF across the federated candidate pool for real IDF weighting
  const docTokenCache = new Map<string, { titleStems: Set<string>; bodyTf: Map<string, number>; len: number }>();
  const dfMap = new Map<string, number>();

  for (const { item } of entries) {
    const titleToks = tokenizeForIndex(item.title, { removeStopwords: true, stem: true });
    const bodyToks = tokenizeForIndex(`${item.title} ${item.snippet} ${item.domain}`, {
      removeStopwords: true,
      stem: true,
    });
    const titleStems = new Set(titleToks.map((t) => t.term));
    const bodyTf = new Map<string, number>();
    for (const t of bodyToks) {
      bodyTf.set(t.term, (bodyTf.get(t.term) ?? 0) + 1);
    }
    for (const stem of bodyTf.keys()) {
      dfMap.set(stem, (dfMap.get(stem) ?? 0) + 1);
    }
    docTokenCache.set(item.id, { titleStems, bodyTf, len: Math.max(1, bodyToks.length) });
  }

  const avgdl =
    Array.from(docTokenCache.values()).reduce((sum, d) => sum + d.len, 0) / Math.max(1, nDocs);
  const k1 = 1.4;
  const b = 0.7;

  const ranked: UnifiedSearchResult[] = entries.map(({ item, seenCount }, origIdx) => {
    const info = docTokenCache.get(item.id)!;
    let bm25Score = 0;
    let titleMatches = 0;
    const matchedTerms: string[] = [];

    for (const qStem of queryStems) {
      const tf = info.bodyTf.get(qStem) ?? 0;
      const inTitle = info.titleStems.has(qStem);
      if (inTitle) titleMatches += 1;
      if (tf > 0 || inTitle) {
        matchedTerms.push(qStem);
      }
      if (tf > 0) {
        const df = dfMap.get(qStem) ?? 1;
        const idf = Math.log(1 + (nDocs - df + 0.5) / (df + 0.5));
        const weightedTf = tf + (inTitle ? 2.4 : 0);
        const norm = 1 - b + b * (info.len / avgdl);
        bm25Score += idf * ((weightedTf * (k1 + 1)) / (weightedTf + k1 * norm));
      }
    }

    const exactPhraseBonus =
      rawLower.length >= 3 && item.title.toLowerCase().includes(rawLower)
        ? 1.5
        : rawLower.length >= 3 && item.snippet.toLowerCase().includes(rawLower)
        ? 0.65
        : 0;

    // Gentle position prior from upstream web engines so authoritative live pages stay near top
    const positionPrior = Math.max(0, 1.2 - origIdx * 0.04);
    const titleMatchRatio = queryStems.length > 0 ? titleMatches / queryStems.length : 0;
    const sourceAuthority = SOURCE_AUTHORITY[item.source] ?? 1.0;
    const consensusBoost = (seenCount - 1) * 1.4;

    const totalScore =
      bm25Score + exactPhraseBonus + positionPrior + sourceAuthority + consensusBoost + titleMatchRatio * 1.1;

    return {
      ...item,
      domain: item.domain || safeDomainFromUrl(item.url),
      ranking: {
        bm25Score: Number((bm25Score + exactPhraseBonus).toFixed(3)),
        titleMatchRatio: Number(titleMatchRatio.toFixed(2)),
        sourceAuthority: Number(sourceAuthority.toFixed(2)),
        consensusBoost: Number(consensusBoost.toFixed(2)),
        totalScore: Number(totalScore.toFixed(3)),
        matchedTerms,
      },
    };
  });

  ranked.sort((a, bItem) => bItem.ranking.totalScore - a.ranking.totalScore);
  return ranked.slice(0, limit);
}

export function describeWmoWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code === 1) return 'Mainly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 65) return 'Rain';
  if (code === 66 || code === 67) return 'Freezing rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code === 85 || code === 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Fair';
}

export interface SpellCheckDecision {
  suggestion: string | null;
  shouldAutoCorrect: boolean;
}

export function isSpaceSplitOnly(original: string, candidate: string): boolean {
  return (
    original.toLowerCase().replace(/\s+/g, '') ===
    candidate.toLowerCase().replace(/\s+/g, '')
  );
}

function isCloseFuzzyEdit(original: string, candidate: string): boolean {
  const a = original.toLowerCase().trim().split(/\s+/);
  const b = candidate.toLowerCase().trim().split(/\s+/);
  if (a.length !== b.length || a.length === 0) return false;
  let changedWords = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    changedWords += 1;
    const maxLen = Math.max(a[i].length, b[i].length);
    const maxDist = maxLen <= 4 ? 1 : maxLen <= 9 ? 2 : 3;
    if (editDistance(a[i], b[i]) > maxDist) return false;
  }
  return changedWords > 0;
}

/**
 * Combines Wikipedia searchinfo suggestions, DuckDuckGo autocomplete, and
 * Kestrel's local Damerau-Levenshtein spell checker to decide whether to
 * auto-correct a typo or offer a "Did you mean?" prompt—without altering
 * valid queries or Wikipedia word-splitting artifacts (e.g. "mine craft").
 */
export function chooseSpellCorrection(input: {
  query: string;
  wikiSuggestion: string | null;
  wikiTotalHits: number | null;
  ddgSuggestions: string[];
  localSuggestion: string | null;
}): SpellCheckDecision {
  const orig = input.query.trim();
  const origLower = orig.toLowerCase();

  if (
    orig.length < 3 ||
    orig.includes('"') ||
    /(?:site|title|body|category):/i.test(orig) ||
    /\b(AND|OR|NOT)\b/.test(orig)
  ) {
    return { suggestion: null, shouldAutoCorrect: false };
  }

  const isValidCandidate = (cand: string | null | undefined): cand is string => {
    if (!cand) return false;
    const trimmed = cand.trim();
    if (!trimmed || trimmed.toLowerCase() === origLower) return false;
    if (isSpaceSplitOnly(orig, trimmed)) return false;
    return true;
  };

  const wikiSug = isValidCandidate(input.wikiSuggestion) ? input.wikiSuggestion.trim() : null;
  const hits = input.wikiTotalHits;

  // High-confidence Wikipedia suggestion when the original query has very few hits
  if (wikiSug && hits !== null && hits < 150) {
    if (hits <= 15 || isCloseFuzzyEdit(orig, wikiSug)) {
      return { suggestion: wikiSug, shouldAutoCorrect: true };
    }
    return { suggestion: wikiSug, shouldAutoCorrect: false };
  }

  // Protect well-established valid queries from spurious split/typo suggestions
  if (hits !== null && hits >= 150) {
    return { suggestion: null, shouldAutoCorrect: false };
  }

  // Fallback to local Damerau-Levenshtein correction when Wikipedia has 0 hits or is unreachable
  if (isValidCandidate(input.localSuggestion) && isCloseFuzzyEdit(orig, input.localSuggestion)) {
    return { suggestion: input.localSuggestion.trim(), shouldAutoCorrect: true };
  }

  // Fallback to DuckDuckGo autocomplete fuzzy match when Wikipedia has 0 hits or is unreachable
  for (const cand of input.ddgSuggestions) {
    if (isValidCandidate(cand) && isCloseFuzzyEdit(orig, cand)) {
      return { suggestion: cand.trim(), shouldAutoCorrect: true };
    }
  }

  return { suggestion: null, shouldAutoCorrect: false };
}
