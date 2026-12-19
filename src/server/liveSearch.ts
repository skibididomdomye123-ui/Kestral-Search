import crypto from 'node:crypto';
import { decodeHtmlEntities } from '../engine/crawler';
import {
  chooseSpellCorrection,
  describeWmoWeatherCode,
  parseRssItems,
  rankUnifiedResults,
  type DictionaryCardData,
  type ImageSearchResult,
  type KnowledgePanel,
  type SearchVertical,
  type UnifiedSearchResponse,
  type UnifiedSearchResult,
  type WeatherCardData,
} from '../engine/metaParser';
import type { SearchEngine } from '../engine/searchEngine';
import { detectQueryIntent } from '../engine/smartAnswers';
import { safeDomainFromUrl } from '../engine/tokenizer';

const UPSTREAM_TIMEOUT_MS = 4500;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 150;

const USER_AGENT = 'KestrelSearch/2.0 (https://kestrel.local; educational-search-engine)';

interface CacheEntry<T> {
  expiresAt: number;
  value: T;
}

const searchCache = new Map<string, CacheEntry<UnifiedSearchResponse>>();
const suggestCache = new Map<string, CacheEntry<string[]>>();
const spellCache = new Map<
  string,
  CacheEntry<{ wikiSuggestion: string | null; wikiTotalHits: number | null; ddgSuggestions: string[] }>
>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}

function makeId(prefix: string, seed: string): string {
  return `${prefix}-${crypto.createHash('sha1').update(seed).digest('hex').slice(0, 10)}`;
}

async function fetchText(url: string, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json,application/xml,text/xml,text/plain;q=0.9,*/*;q=0.1',
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson<T>(url: string, timeoutMs = UPSTREAM_TIMEOUT_MS): Promise<T | null> {
  const txt = await fetchText(url, timeoutMs);
  if (!txt) return null;
  try {
    return JSON.parse(txt) as T;
  } catch {
    return null;
  }
}

function isSafeHttpUrl(url: unknown): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url);
}

// 1. Live Full-Web Search (Bing RSS)
async function fetchBingWebResults(query: string): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=15&setlang=en-US&cc=US&mkt=en-US`;
  const xml = await fetchText(url);
  if (!xml) return [];
  const items = parseRssItems(xml, 15);
  return items.map((item) => ({
    id: makeId('web', item.link),
    url: item.link,
    domain: safeDomainFromUrl(item.link),
    title: item.title,
    snippet: item.description || item.title,
    source: 'web',
    sourceLabel: 'Web',
    publishedAt: item.pubDate,
  }));
}

// 2. Wikipedia Knowledge Panel + Encyclopedia Results
async function fetchWikipediaData(query: string): Promise<{
  results: Omit<UnifiedSearchResult, 'ranking'>[];
  panel: KnowledgePanel | null;
  related: string[];
}> {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6` +
    `&prop=extracts|pageimages|info|description&exintro=1&explaintext=1&exsentences=4` +
    `&inprop=url&pithumbsize=480&format=json`;

  const data = await fetchJson<{
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          index?: number;
          title: string;
          extract?: string;
          description?: string;
          fullurl?: string;
          thumbnail?: { source?: string };
        }
      >;
    };
  }>(url);

  const pagesMap = data?.query?.pages;
  if (!pagesMap) return { results: [], panel: null, related: [] };

  const pages = Object.values(pagesMap).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const results: Omit<UnifiedSearchResult, 'ranking'>[] = pages
    .filter((p) => isSafeHttpUrl(p.fullurl) && p.title)
    .map((p) => ({
      id: makeId('wiki', p.fullurl!),
      url: p.fullurl!,
      domain: 'en.wikipedia.org',
      title: `${p.title} — Wikipedia`,
      snippet: (p.extract || p.description || '').replace(/\s+/g, ' ').trim().slice(0, 320),
      source: 'wikipedia',
      sourceLabel: 'Wikipedia',
      thumbnailUrl: isSafeHttpUrl(p.thumbnail?.source) ? p.thumbnail!.source : undefined,
    }));

  const top = pages[0];
  let panel: KnowledgePanel | null = null;
  if (top && isSafeHttpUrl(top.fullurl) && top.extract && top.extract.trim().length > 40) {
    panel = {
      title: top.title,
      subtitle: top.description,
      extract: top.extract.replace(/\s+/g, ' ').trim().slice(0, 480),
      url: top.fullurl,
      thumbnailUrl: isSafeHttpUrl(top.thumbnail?.source) ? top.thumbnail!.source : undefined,
      source: 'Wikipedia',
      relatedTopics: pages.slice(1, 6).map((p) => p.title).filter(Boolean),
    };
  }

  return {
    results,
    panel,
    related: pages.slice(1, 6).map((p) => p.title).filter(Boolean),
  };
}

// 3. Google News RSS
async function fetchNewsResults(query: string, limit = 16): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchText(url);
  if (!xml) return [];
  const items = parseRssItems(xml, limit);
  return items.map((item) => {
    // Strip trailing " - Publisher" when Google News appends it
    let cleanTitle = item.title;
    let publisher = item.source;
    if (publisher && cleanTitle.endsWith(` - ${publisher}`)) {
      cleanTitle = cleanTitle.slice(0, -(publisher.length + 3)).trim();
    } else {
      const dashIdx = cleanTitle.lastIndexOf(' - ');
      if (dashIdx > 20) {
        publisher = publisher || cleanTitle.slice(dashIdx + 3).trim();
        cleanTitle = cleanTitle.slice(0, dashIdx).trim();
      }
    }
    const rawDesc = (item.description || '').trim();
    const normTitle = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const normPub = (publisher || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const normDesc = rawDesc.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const strippedDesc = normPub ? normDesc.replace(normPub, '').trim() : normDesc;
    const isRedundant =
      !rawDesc ||
      strippedDesc === normTitle ||
      normDesc.startsWith(normTitle) && normDesc.length <= normTitle.length + normPub.length + 16;

    const cleanSnippet = isRedundant
      ? `Recent coverage published by ${publisher || 'news source'}.`
      : rawDesc;

    return {
      id: makeId('news', item.link),
      url: item.link,
      domain: publisher ? publisher.toLowerCase().replace(/\s+/g, '') : safeDomainFromUrl(item.link),
      title: cleanTitle,
      snippet: cleanSnippet,
      source: 'news',
      sourceLabel: publisher || 'News',
      publishedAt: item.pubDate,
      meta: { publisher: publisher || undefined },
    };
  });
}

// 4. Wikimedia Commons Images
async function fetchImages(query: string, limit = 24): Promise<ImageSearchResult[]> {
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&generator=search` +
    `&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=${limit}` +
    `&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=640&format=json`;

  const data = await fetchJson<{
    query?: {
      pages?: Record<
        string,
        {
          pageid: number;
          index?: number;
          title: string;
          imageinfo?: {
            url?: string;
            thumburl?: string;
            descriptionurl?: string;
            width?: number;
            height?: number;
            mime?: string;
            extmetadata?: {
              Artist?: { value?: string };
              LicenseShortName?: { value?: string };
            };
          }[];
        }
      >;
    };
  }>(url);

  const pagesMap = data?.query?.pages;
  if (!pagesMap) return [];

  const images: ImageSearchResult[] = [];
  const sorted = Object.values(pagesMap).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));

  for (const page of sorted) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = (info.mime || '').toLowerCase();
    if (!mime.startsWith('image/') || mime.includes('svg') || mime.includes('tiff')) continue;
    const thumb = info.thumburl || info.url;
    const full = info.url || info.thumburl;
    const src = info.descriptionurl || full;
    if (!isSafeHttpUrl(thumb) || !isSafeHttpUrl(full) || !isSafeHttpUrl(src)) continue;

    const cleanTitle = page.title
      .replace(/^File:/i, '')
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_/g, ' ')
      .trim();

    const rawArtist = info.extmetadata?.Artist?.value || '';
    const author = decodeHtmlEntities(rawArtist.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim().slice(0, 60);

    images.push({
      id: makeId('img', full),
      title: cleanTitle || query,
      imageUrl: full,
      thumbnailUrl: thumb,
      sourceUrl: src,
      width: info.width ?? 0,
      height: info.height ?? 0,
      domain: 'commons.wikimedia.org',
      author: author || undefined,
      license: info.extmetadata?.LicenseShortName?.value || undefined,
    });
  }

  return images;
}

// 5. GitHub Repositories
async function fetchGitHubRepos(query: string, limit = 8): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}`;
  const data = await fetchJson<{
    items?: {
      id: number;
      full_name: string;
      html_url: string;
      description?: string;
      stargazers_count?: number;
      language?: string;
      updated_at?: string;
    }[];
  }>(url);

  if (!data?.items) return [];
  return data.items
    .filter((repo) => isSafeHttpUrl(repo.html_url))
    .map((repo) => ({
      id: makeId('gh', repo.html_url),
      url: repo.html_url,
      domain: 'github.com',
      title: repo.full_name,
      snippet: repo.description || `Open-source repository on GitHub${repo.language ? ` written in ${repo.language}` : ''}.`,
      source: 'github',
      sourceLabel: 'GitHub',
      publishedAt: repo.updated_at,
      meta: {
        stars: repo.stargazers_count ?? 0,
        language: repo.language || undefined,
      },
    }));
}

// 6. Stack Overflow Q&A
async function fetchStackOverflow(query: string, limit = 8): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url =
    `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance` +
    `&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=${limit}`;
  const data = await fetchJson<{
    items?: {
      question_id: number;
      title: string;
      link: string;
      score: number;
      answer_count: number;
      is_answered: boolean;
      tags?: string[];
      creation_date?: number;
    }[];
  }>(url);

  if (!data?.items) return [];
  return data.items
    .filter((q) => isSafeHttpUrl(q.link))
    .map((q) => ({
      id: makeId('so', q.link),
      url: q.link,
      domain: 'stackoverflow.com',
      title: decodeHtmlEntities(q.title),
      snippet: `${q.answer_count} ${q.answer_count === 1 ? 'answer' : 'answers'} · ${q.score} votes${q.tags?.length ? ` · Tagged: ${q.tags.slice(0, 4).join(', ')}` : ''}`,
      source: 'stackoverflow',
      sourceLabel: 'Stack Overflow',
      publishedAt: q.creation_date ? new Date(q.creation_date * 1000).toISOString() : undefined,
      meta: {
        score: q.score,
        comments: q.answer_count,
        isAccepted: q.is_answered,
      },
    }));
}

// 7. Hacker News Discussions
async function fetchHackerNews(query: string, limit = 6): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=${limit}&tags=story`;
  const data = await fetchJson<{
    hits?: {
      objectID: string;
      title?: string;
      url?: string;
      points?: number;
      num_comments?: number;
      created_at?: string;
      author?: string;
    }[];
  }>(url);

  if (!data?.hits) return [];
  return data.hits
    .filter((h) => h.title)
    .map((h) => {
      const targetUrl = isSafeHttpUrl(h.url)
        ? h.url
        : `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`;
      return {
        id: makeId('hn', h.objectID),
        url: targetUrl,
        domain: safeDomainFromUrl(targetUrl),
        title: h.title!,
        snippet: `Discussion on Hacker News by ${h.author || 'anonymous'} with ${h.points ?? 0} points and ${h.num_comments ?? 0} comments.`,
        source: 'hackernews',
        sourceLabel: 'Hacker News',
        publishedAt: h.created_at,
        meta: {
          score: h.points ?? 0,
          comments: h.num_comments ?? 0,
          author: h.author,
        },
      };
    });
}

// 8. Open Library Books
async function fetchBooks(query: string, limit = 15): Promise<Omit<UnifiedSearchResult, 'ranking'>[]> {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&fields=key,title,author_name,first_publish_year,edition_count,cover_i,subject`;
  const data = await fetchJson<{
    docs?: {
      key: string;
      title: string;
      author_name?: string[];
      first_publish_year?: number;
      edition_count?: number;
      cover_i?: number;
      subject?: string[];
    }[];
  }>(url);

  if (!data?.docs) return [];
  return data.docs
    .filter((b) => b.key && b.title)
    .map((b) => {
      const link = `https://openlibrary.org${b.key}`;
      const author = b.author_name?.slice(0, 2).join(', ') || 'Unknown author';
      const coverUrl = b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : undefined;
      const subjects = b.subject?.slice(0, 4).join(', ');
      return {
        id: makeId('book', b.key),
        url: link,
        domain: 'openlibrary.org',
        title: b.title,
        snippet: `By ${author}${b.first_publish_year ? ` · First published ${b.first_publish_year}` : ''}${b.edition_count ? ` · ${b.edition_count} editions` : ''}${subjects ? `. Topics: ${subjects}` : ''}.`,
        source: 'book',
        sourceLabel: 'Open Library',
        thumbnailUrl: coverUrl,
        meta: {
          author,
          year: b.first_publish_year,
        },
      };
    });
}

// 9. Live Weather Card (Open-Meteo)
async function fetchWeather(location: string): Promise<WeatherCardData | null> {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&format=json`;
  const geo = await fetchJson<{
    results?: {
      name: string;
      admin1?: string;
      country?: string;
      latitude: number;
      longitude: number;
      timezone?: string;
    }[];
  }>(geoUrl, 3500);

  const place = geo?.results?.[0];
  if (!place) return null;

  const forecastUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=5`;

  const wx = await fetchJson<{
    timezone?: string;
    current?: {
      temperature_2m: number;
      relative_humidity_2m: number;
      wind_speed_10m: number;
      weather_code: number;
    };
    daily?: {
      time: string[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      weather_code: number[];
    };
  }>(forecastUrl, 3500);

  if (!wx?.current || !wx.daily) return null;

  return {
    location: place.name,
    region: place.admin1 || '',
    country: place.country || '',
    timezone: wx.timezone || place.timezone || 'UTC',
    tempC: Math.round(wx.current.temperature_2m * 10) / 10,
    humidity: Math.round(wx.current.relative_humidity_2m),
    windKmh: Math.round(wx.current.wind_speed_10m * 10) / 10,
    weatherCode: wx.current.weather_code,
    condition: describeWmoWeatherCode(wx.current.weather_code),
    daily: wx.daily.time.slice(0, 5).map((date, idx) => ({
      date,
      maxC: Math.round(wx.daily!.temperature_2m_max[idx]),
      minC: Math.round(wx.daily!.temperature_2m_min[idx]),
      weatherCode: wx.daily!.weather_code[idx],
      condition: describeWmoWeatherCode(wx.daily!.weather_code[idx]),
    })),
  };
}

// 10. Free Dictionary Card
async function fetchDictionary(word: string): Promise<DictionaryCardData | null> {
  const clean = word.toLowerCase().replace(/[^a-z-]/g, '');
  if (!clean || clean.length < 2) return null;
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`;
  const data = await fetchJson<
    {
      word: string;
      phonetic?: string;
      phonetics?: { text?: string }[];
      meanings?: {
        partOfSpeech: string;
        definitions: { definition: string; example?: string }[];
      }[];
    }[]
  >(url, 3000);

  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry || !entry.meanings?.length) return null;

  return {
    word: entry.word,
    phonetic: entry.phonetic || entry.phonetics?.find((p) => p.text)?.text,
    meanings: entry.meanings.slice(0, 3).map((m) => ({
      partOfSpeech: m.partOfSpeech,
      definitions: m.definitions.slice(0, 2).map((d) => ({
        definition: d.definition,
        example: d.example,
      })),
    })),
  };
}

// 11. Live Real-World Autocomplete (DDG + Wikipedia + Local Trie)
export async function getLiveSuggestions(
  prefix: string,
  engine: SearchEngine,
  limit = 7
): Promise<string[]> {
  const trimmed = prefix.trim().slice(0, 80);
  if (!trimmed) return [];

  const cacheKey = trimmed.toLowerCase();
  const cached = getCached(suggestCache, cacheKey);
  if (cached) return cached.slice(0, limit);

  const localHits = engine.suggest(trimmed, 3);
  const [ddgRes, wikiRes] = await Promise.all([
    fetchJson<[string, string[]]>(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&type=list`,
      2200
    ),
    fetchJson<[string, string[]]>(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(trimmed)}&limit=4&format=json`,
      2200
    ),
  ]);

  const ddgList = Array.isArray(ddgRes?.[1]) ? ddgRes[1] : [];
  const wikiList = Array.isArray(wikiRes?.[1]) ? wikiRes[1] : [];

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const item of [...ddgList, ...wikiList, ...localHits]) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    const norm = clean.toLowerCase();
    if (!clean || norm === cacheKey || seen.has(norm)) continue;
    seen.add(norm);
    merged.push(clean);
    if (merged.length >= limit) break;
  }

  setCached(suggestCache, cacheKey, merged);
  return merged;
}

// Helper: detect if a query looks technical/code-related to include GitHub + Stack Overflow on "All"
const CODE_SIGNAL_REGEX = /\b(code|programming|python|javascript|typescript|react|node|rust|golang|java|c\+\+|sql|api|github|error|exception|bug|algorithm|docker|kubernetes|linux|git|css|html|regex|http|database|server|framework|library|sdk|npm|pip|async|compiler|trie|bm25|index)\b/i;

// Helper: fetch real-world spell correction signals from Wikipedia + DuckDuckGo
async function fetchLiveSpellSignals(query: string): Promise<{
  wikiSuggestion: string | null;
  wikiTotalHits: number | null;
  ddgSuggestions: string[];
}> {
  const key = query.trim().toLowerCase();
  const cached = getCached(spellCache, key);
  if (cached) return cached;

  const [wikiData, ddgData] = await Promise.all([
    fetchJson<{
      query?: {
        searchinfo?: {
          totalhits?: number;
          suggestion?: string;
        };
      };
    }>(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srinfo=suggestion|totalhits&srlimit=1&format=json`,
      2800
    ),
    fetchJson<[string, string[]]>(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`,
      2200
    ),
  ]);

  const info = wikiData?.query?.searchinfo;
  const result = {
    wikiSuggestion: typeof info?.suggestion === 'string' ? info.suggestion.trim() : null,
    wikiTotalHits: typeof info?.totalhits === 'number' ? info.totalhits : null,
    ddgSuggestions: Array.isArray(ddgData?.[1]) ? ddgData[1].filter((x): x is string => typeof x === 'string') : [],
  };

  setCached(spellCache, key, result);
  return result;
}

export async function runUnifiedSearch(
  rawQuery: string,
  vertical: SearchVertical,
  engine: SearchEngine,
  options: { raw?: boolean; _skipSpellCheck?: boolean } = {}
): Promise<UnifiedSearchResponse> {
  const startedAt = performance.now();
  const query = rawQuery.trim().slice(0, 240);
  const cacheKey = `${vertical}:${options.raw ? 'raw' : 'auto'}:${query.toLowerCase()}`;

  const hit = getCached(searchCache, cacheKey);
  if (hit) {
    return {
      ...hit,
      executionMs: Number((performance.now() - startedAt).toFixed(2)),
      cached: true,
    };
  }

  const intent = detectQueryIntent(query);
  let spellSuggestion: string | null = null;

  // Run multi-source spell check before dispatching upstream vertical searches
  if (
    !options._skipSpellCheck &&
    vertical !== 'local' &&
    intent.kind !== 'calculator' &&
    intent.kind !== 'unit' &&
    query.length >= 3 &&
    !query.includes('"')
  ) {
    const checkTarget = intent.kind === 'define' ? intent.word : query;
    const localDidYouMean = engine.search(checkTarget, { limit: 1 }).didYouMean;
    const signals = await fetchLiveSpellSignals(checkTarget);
    const decision = chooseSpellCorrection({
      query: checkTarget,
      wikiSuggestion: signals.wikiSuggestion,
      wikiTotalHits: signals.wikiTotalHits,
      ddgSuggestions: signals.ddgSuggestions,
      localSuggestion: localDidYouMean,
    });

    if (decision.suggestion) {
      const correctedFull =
        intent.kind === 'define' ? `define ${decision.suggestion}` : decision.suggestion;
      spellSuggestion = correctedFull;

      if (!options.raw && decision.shouldAutoCorrect) {
        const correctedResponse = await runUnifiedSearch(correctedFull, vertical, engine, {
          raw: true,
          _skipSpellCheck: true,
        });
        const finalResp: UnifiedSearchResponse = {
          ...correctedResponse,
          originalQuery: query,
          correctedQuery: correctedFull,
          autoCorrected: true,
          didYouMean: null,
          executionMs: Number((performance.now() - startedAt).toFixed(2)),
          cached: false,
        };
        setCached(searchCache, cacheKey, finalResp);
        return finalResp;
      }
    }
  }

  const calculatorCard = intent.kind === 'calculator' ? intent.card : null;
  const unitCard = intent.kind === 'unit' ? intent.card : null;

  let weatherCard: WeatherCardData | null = null;
  let dictionaryCard: DictionaryCardData | null = null;
  let knowledgePanel: KnowledgePanel | null = null;
  let images: ImageSearchResult[] = [];
  let relatedQueries: string[] = [];
  const sourcesQueried: string[] = [];
  let candidates: Omit<UnifiedSearchResult, 'ranking'>[] = [];
  let didYouMean: string | null = spellSuggestion;

  // Kick off instant live answer cards when intent matches
  const weatherPromise =
    intent.kind === 'weather' ? fetchWeather(intent.location) : Promise.resolve(null);
  const dictPromise =
    intent.kind === 'define'
      ? fetchDictionary(intent.word)
      : vertical === 'all' && /^[a-zA-Z]{4,20}$/.test(query)
      ? fetchDictionary(query)
      : Promise.resolve(null);

  if (vertical === 'images') {
    sourcesQueried.push('Wikimedia Commons');
    images = await fetchImages(query, 28);
  } else if (vertical === 'news') {
    sourcesQueried.push('Google News');
    const newsItems = await fetchNewsResults(query, 20);
    candidates.push(...newsItems);
  } else if (vertical === 'code') {
    sourcesQueried.push('GitHub', 'Stack Overflow', 'Hacker News');
    const [gh, so, hn] = await Promise.all([
      fetchGitHubRepos(query, 10),
      fetchStackOverflow(query, 10),
      fetchHackerNews(query, 6),
    ]);
    candidates.push(...gh, ...so, ...hn);
  } else if (vertical === 'books') {
    sourcesQueried.push('Open Library');
    candidates.push(...(await fetchBooks(query, 18)));
  } else if (vertical === 'all') {
    const localSearch = engine.search(query, { limit: 5 });
    if (!didYouMean && localSearch.didYouMean) {
      didYouMean = localSearch.didYouMean;
    }

    const wantsCode = CODE_SIGNAL_REGEX.test(query);
    sourcesQueried.push('Web', 'Wikipedia', 'News', 'Local Index');
    if (wantsCode) sourcesQueried.push('GitHub', 'Stack Overflow');

    const wikiQuery = intent.kind === 'weather' ? intent.location : query;
    const [bingRes, wikiRes, newsRes, ghRes, soRes, liveAc] = await Promise.all([
      fetchBingWebResults(query),
      fetchWikipediaData(wikiQuery),
      fetchNewsResults(query, 4),
      wantsCode ? fetchGitHubRepos(query, 4) : Promise.resolve([]),
      wantsCode ? fetchStackOverflow(query, 4) : Promise.resolve([]),
      getLiveSuggestions(query, engine, 6),
    ]);

    candidates.push(
      ...bingRes,
      ...(intent.kind === 'weather' ? [] : wikiRes.results),
      ...newsRes.slice(0, 3),
      ...ghRes,
      ...soRes
    );

    // Include strong local corpus matches too
    for (const lr of localSearch.results) {
      if (lr.score.bm25Total >= 1.8) {
        candidates.push({
          id: `local-${lr.docId}`,
          url: lr.url,
          domain: lr.domain,
          title: lr.title,
          snippet: lr.snippet.map((s) => s.text).join(''),
          source: 'local',
          sourceLabel: 'Local Index',
          localDocId: lr.docId,
          meta: {
            pageRank: lr.pageRank,
            inlinks: lr.inlinksCount,
          },
        });
      }
    }

    knowledgePanel = wikiRes.panel;
    relatedQueries = Array.from(
      new Set([...liveAc, ...wikiRes.related])
    )
      .filter((r) => r.toLowerCase() !== query.toLowerCase())
      .slice(0, 6);
  }

  const [wx, dict] = await Promise.all([weatherPromise, dictPromise]);
  weatherCard = wx;
  dictionaryCard = dict;

  const rankedResults =
    vertical === 'images' ? [] : rankUnifiedResults(query, candidates, 28);

  const response: UnifiedSearchResponse = {
    query,
    vertical,
    executionMs: Number((performance.now() - startedAt).toFixed(2)),
    totalResults: vertical === 'images' ? images.length : rankedResults.length,
    results: rankedResults,
    images,
    knowledgePanel,
    weatherCard,
    dictionaryCard,
    calculatorCard,
    unitCard,
    relatedQueries,
    sourcesQueried,
    didYouMean: spellSuggestion ?? (rankedResults.length === 0 ? didYouMean : null),
    liveIndexedCount: engine.getStats().totalDocs,
    cached: false,
  };

  setCached(searchCache, cacheKey, response);
  return response;
}
