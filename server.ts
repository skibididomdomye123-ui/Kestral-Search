import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  isPrivateOrBlockedIp,
  parseHtmlDocument,
  validateCrawlUrlFormat,
} from './src/engine/crawler';
import { SearchEngine } from './src/engine/searchEngine';
import { SEED_CORPUS } from './src/engine/seedCorpus';
import { normalizeUrl, safeDomainFromUrl, traceTokens } from './src/engine/tokenizer';
import type {
  CrawlPageOutcome,
  CrawlResponse,
  RankConfig,
  SearchDocument,
  SortMode,
} from './src/engine/types';
import type { SearchVertical } from './src/engine/metaParser';
import { getLiveSuggestions, runUnifiedSearch } from './src/server/liveSearch';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MAX_CORPUS_DOCS = 250;
const MAX_CRAWL_BYTES = 1_500_000;
const CRAWL_TIMEOUT_MS = 7000;
const MAX_REDIRECTS = 3;

const DATA_DIR = path.resolve(__dirname, 'data');
const CORPUS_FILE = path.resolve(DATA_DIR, 'corpus.json');

function ensureConfinedPath(targetPath: string, baseDir: string): boolean {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}

function loadCorpusFromDisk(): SearchDocument[] {
  try {
    if (!ensureConfinedPath(CORPUS_FILE, DATA_DIR)) {
      return SEED_CORPUS;
    }
    if (!fs.existsSync(CORPUS_FILE)) {
      return SEED_CORPUS;
    }
    const raw = fs.readFileSync(CORPUS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter(
        (d): d is SearchDocument =>
          d &&
          typeof d.id === 'string' &&
          typeof d.url === 'string' &&
          typeof d.title === 'string' &&
          typeof d.body === 'string'
      );
    }
  } catch (err) {
    console.warn('Could not read saved corpus, starting with seed corpus:', (err as Error).message);
  }
  return SEED_CORPUS;
}

function saveCorpusToDisk(docs: SearchDocument[]): void {
  try {
    if (!ensureConfinedPath(CORPUS_FILE, DATA_DIR)) {
      return;
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CORPUS_FILE, JSON.stringify(docs, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Failed to persist corpus to disk:', (err as Error).message);
  }
}

async function assertUrlResolvesPublicly(rawUrl: string): Promise<URL> {
  const check = validateCrawlUrlFormat(rawUrl);
  if (!check.valid) {
    throw new Error(check.reason);
  }
  const url = check.url;
  const host = url.hostname.startsWith('[') && url.hostname.endsWith(']')
    ? url.hostname.slice(1, -1)
    : url.hostname;

  // If hostname is already a literal IP, validateCrawlUrlFormat already checked it
  if (/^[\d.]+$/.test(host) || host.includes(':')) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error('Blocked private or loopback IP address.');
    }
    return url;
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw new Error(`Could not resolve host "${host}".`);
  }

  if (!records || records.length === 0) {
    throw new Error(`No DNS records found for "${host}".`);
  }

  for (const record of records) {
    if (isPrivateOrBlockedIp(record.address)) {
      throw new Error(`Host "${host}" resolves to a private or restricted IP address.`);
    }
  }

  return url;
}

async function fetchHtmlSafely(rawUrl: string): Promise<{ finalUrl: string; html: string }> {
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertUrlResolvesPublicly(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(safeUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'KestrelSearchBot/1.0 (+educational-search-engine)',
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      const message = err instanceof Error && err.name === 'AbortError'
        ? 'Request timed out.'
        : 'Unable to reach remote server.';
      throw new Error(message);
    }

    clearTimeout(timer);

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location) {
        throw new Error(`Redirect (${response.status}) missing Location header.`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error('Too many redirects.');
      }
      const nextUrl = new URL(location, safeUrl.toString()).toString();
      currentUrl = nextUrl;
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || 'error'}`);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml') && !contentType.includes('text/plain')) {
      throw new Error(`Unsupported content type: ${contentType || 'unknown'}`);
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_CRAWL_BYTES) {
      throw new Error('Page exceeds maximum crawl size limit (1.5 MB).');
    }

    // Stream body with strict byte cap
    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error('Empty response body.');
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_CRAWL_BYTES) {
          await reader.cancel();
          throw new Error('Page exceeded 1.5 MB size limit while streaming.');
        }
        chunks.push(value);
      }
    }

    const decoder = new TextDecoder('utf-8', { fatal: false });
    const html = decoder.decode(Buffer.concat(chunks));
    return { finalUrl: normalizeUrl(safeUrl.toString()), html };
  }

  throw new Error('Redirect limit exceeded.');
}

function parseFiniteParam(raw: unknown): number | undefined {
  if (typeof raw !== 'string' || raw.trim() === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

function parseSortMode(raw: unknown): SortMode {
  if (raw === 'pagerank' || raw === 'bm25' || raw === 'newest' || raw === 'relevance') {
    return raw;
  }
  return 'relevance';
}

function createIdFromUrl(url: string): string {
  const hash = crypto.createHash('sha1').update(normalizeUrl(url)).digest('hex').slice(0, 12);
  return `doc-${hash}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  const engine = new SearchEngine(loadCorpusFromDisk());
  let crawlInFlight = false;

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, docs: engine.getStats().totalDocs });
  });

  app.get('/api/stats', (_req, res) => {
    res.json(engine.getStats());
  });

  app.get('/api/config', (_req, res) => {
    res.json(engine.getConfig());
  });

  app.post('/api/config', (req, res) => {
    const body = req.body ?? {};
    const partial: Partial<RankConfig> = {
      k1: typeof body.k1 === 'number' ? body.k1 : undefined,
      b: typeof body.b === 'number' ? body.b : undefined,
      titleBoost: typeof body.titleBoost === 'number' ? body.titleBoost : undefined,
      headingBoost: typeof body.headingBoost === 'number' ? body.headingBoost : undefined,
      urlBoost: typeof body.urlBoost === 'number' ? body.urlBoost : undefined,
      phraseBoost: typeof body.phraseBoost === 'number' ? body.phraseBoost : undefined,
      pageRankWeight: typeof body.pageRankWeight === 'number' ? body.pageRankWeight : undefined,
      dampingFactor: typeof body.dampingFactor === 'number' ? body.dampingFactor : undefined,
    };
    const updated = engine.updateConfig(partial);
    res.json({ config: updated, stats: engine.getStats() });
  });

  app.get('/api/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 300) : '';
    const category = typeof req.query.category === 'string' ? req.query.category : null;
    const sort = parseSortMode(req.query.sort);
    const limit = parseFiniteParam(req.query.limit) ?? 50;

    const hasOverride =
      req.query.k1 !== undefined ||
      req.query.b !== undefined ||
      req.query.titleBoost !== undefined ||
      req.query.headingBoost !== undefined ||
      req.query.urlBoost !== undefined ||
      req.query.phraseBoost !== undefined ||
      req.query.pageRankWeight !== undefined;

    const configOverride: Partial<RankConfig> | undefined = hasOverride
      ? {
          k1: parseFiniteParam(req.query.k1),
          b: parseFiniteParam(req.query.b),
          titleBoost: parseFiniteParam(req.query.titleBoost),
          headingBoost: parseFiniteParam(req.query.headingBoost),
          urlBoost: parseFiniteParam(req.query.urlBoost),
          phraseBoost: parseFiniteParam(req.query.phraseBoost),
          pageRankWeight: parseFiniteParam(req.query.pageRankWeight),
        }
      : undefined;

    // Filter out undefined entries so defaults are preserved
    if (configOverride) {
      for (const k of Object.keys(configOverride) as (keyof RankConfig)[]) {
        if (configOverride[k] === undefined) {
          delete configOverride[k];
        }
      }
    }

    const result = engine.search(q, { category, sort, configOverride, limit });
    res.json(result);
  });

  app.get('/api/web-search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 240) : '';
    const rawVertical = typeof req.query.vertical === 'string' ? req.query.vertical.toLowerCase() : 'all';
    const vertical: SearchVertical =
      rawVertical === 'images' ||
      rawVertical === 'news' ||
      rawVertical === 'code' ||
      rawVertical === 'books' ||
      rawVertical === 'local'
        ? rawVertical
        : 'all';

    if (!q) {
      res.status(400).json({ error: 'Search query is required.' });
      return;
    }

    try {
      const raw = req.query.raw === '1';
      const payload = await runUnifiedSearch(q, vertical, engine, { raw });
      res.json(payload);
    } catch {
      res.status(502).json({ error: 'Unable to fetch live search results right now.' });
    }
  });

  app.get('/api/suggest', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    const mode = req.query.mode === 'local' ? 'local' : 'live';
    const limit = Math.min(10, Math.max(1, parseFiniteParam(req.query.limit) ?? 7));
    if (mode === 'local') {
      res.json({ query: q, suggestions: engine.suggest(q, limit) });
      return;
    }
    const suggestions = await getLiveSuggestions(q, engine, limit);
    res.json({ query: q, suggestions });
  });

  app.get('/api/index/terms', (req, res) => {
    const filter = typeof req.query.filter === 'string' ? req.query.filter.slice(0, 80) : '';
    const limit = Math.min(120, Math.max(10, parseFiniteParam(req.query.limit) ?? 60));
    res.json(engine.getTerms(filter, limit));
  });

  app.get('/api/index/postings', (req, res) => {
    const term = typeof req.query.term === 'string' ? req.query.term.slice(0, 80) : '';
    if (!term.trim()) {
      res.status(400).json({ error: 'Term parameter is required.' });
      return;
    }
    const entry = engine.getPostingList(term);
    if (!entry) {
      res.status(404).json({ error: `No indexed postings found for "${term}".` });
      return;
    }
    res.json(entry);
  });

  app.get('/api/index/tokenize', (req, res) => {
    const text = typeof req.query.text === 'string' ? req.query.text.slice(0, 1000) : '';
    res.json({ text, tokens: traceTokens(text) });
  });

  app.get('/api/documents', (_req, res) => {
    res.json({ documents: engine.getDocumentSummaries(), stats: engine.getStats() });
  });

  app.get('/api/documents/:id', (req, res) => {
    const doc = engine.getDocumentDetail(req.params.id);
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    res.json(doc);
  });

  app.post('/api/documents', (req, res) => {
    const body = req.body ?? {};
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
    const rawUrl = typeof body.url === 'string' ? body.url.trim().slice(0, 400) : '';
    const content = typeof body.body === 'string' ? body.body.trim().slice(0, 50_000) : '';
    const category = typeof body.category === 'string' && body.category.trim()
      ? body.category.trim().slice(0, 48)
      : 'Custom';
    const rawHeadings = Array.isArray(body.headings)
      ? body.headings.filter((h: unknown): h is string => typeof h === 'string').map((h: string) => h.trim()).filter(Boolean).slice(0, 16)
      : [];
    const rawOutlinks = Array.isArray(body.outlinks)
      ? body.outlinks
          .filter((l: unknown): l is string => typeof l === 'string')
          .map((l: string) => l.trim())
          .filter((l: string) => /^https?:\/\//i.test(l))
          .map((l: string) => normalizeUrl(l))
          .slice(0, 30)
      : [];

    if (!title || title.length < 2) {
      res.status(400).json({ error: 'Please provide a document title (at least 2 characters).' });
      return;
    }
    if (!content || content.length < 20) {
      res.status(400).json({ error: 'Please provide document content (at least 20 characters).' });
      return;
    }

    let finalUrl = rawUrl;
    if (!finalUrl) {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'note';
      finalUrl = `https://custom.local/${slug}-${Date.now().toString(36)}`;
    } else {
      try {
        const parsed = new URL(finalUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          res.status(400).json({ error: 'Document URL must start with http:// or https://.' });
          return;
        }
        finalUrl = normalizeUrl(parsed.toString());
      } catch {
        res.status(400).json({ error: 'Document URL is not valid.' });
        return;
      }
    }

    if (engine.getStats().totalDocs >= MAX_CORPUS_DOCS) {
      res.status(400).json({ error: `Index capacity reached (${MAX_CORPUS_DOCS} documents). Delete a document first.` });
      return;
    }

    const doc: SearchDocument = {
      id: createIdFromUrl(finalUrl),
      url: finalUrl,
      domain: safeDomainFromUrl(finalUrl),
      title,
      headings: rawHeadings,
      body: content,
      summary: content.slice(0, 220),
      category,
      outlinks: rawOutlinks,
      source: 'custom',
      indexedAt: new Date().toISOString(),
    };

    const outcome = engine.upsertDocument(doc);
    saveCorpusToDisk(engine.getAllDocuments());
    res.status(201).json({
      status: outcome.status,
      document: engine.getDocumentDetail(outcome.doc.id),
      stats: engine.getStats(),
    });
  });

  app.delete('/api/documents/:id', (req, res) => {
    const deleted = engine.deleteDocument(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }
    saveCorpusToDisk(engine.getAllDocuments());
    res.json({ deleted: true, id: req.params.id, stats: engine.getStats() });
  });

  app.post('/api/crawl', async (req, res) => {
    if (crawlInFlight) {
      res.status(429).json({ error: 'Another crawl is currently running. Please wait a moment.' });
      return;
    }

    const body = req.body ?? {};
    const seedInput = typeof body.url === 'string' ? body.url.trim() : '';
    const maxPages = Math.min(10, Math.max(1, Math.floor(Number(body.maxPages) || 3)));
    const maxDepth = Math.min(2, Math.max(0, Math.floor(Number(body.maxDepth) || 1)));
    const sameDomainOnly = body.sameDomainOnly !== false;
    const category = typeof body.category === 'string' && body.category.trim()
      ? body.category.trim().slice(0, 48)
      : 'Web Crawl';

    const formatCheck = validateCrawlUrlFormat(seedInput);
    if (!formatCheck.valid) {
      res.status(400).json({ error: formatCheck.reason });
      return;
    }

    crawlInFlight = true;
    const startedAt = performance.now();
    const outcomes: CrawlPageOutcome[] = [];
    let pagesIndexed = 0;
    let pagesUpdated = 0;

    try {
      const normalizedSeed = normalizeUrl(formatCheck.url.toString());
      const seedDomain = safeDomainFromUrl(normalizedSeed);
      const visited = new Set<string>();
      const queue: { url: string; depth: number }[] = [{ url: normalizedSeed, depth: 0 }];

      while (queue.length > 0 && outcomes.length < maxPages) {
        if (engine.getStats().totalDocs >= MAX_CORPUS_DOCS) {
          outcomes.push({
            url: queue[0].url,
            status: 'skipped',
            message: `Index limit (${MAX_CORPUS_DOCS} documents) reached.`,
          });
          break;
        }

        const item = queue.shift()!;
        const canonical = normalizeUrl(item.url);
        if (visited.has(canonical)) continue;
        visited.add(canonical);

        try {
          const { finalUrl, html } = await fetchHtmlSafely(canonical);
          const parsedPage = parseHtmlDocument(html, finalUrl);

          if (!parsedPage.body || parsedPage.body.length < 30) {
            outcomes.push({
              url: finalUrl,
              status: 'skipped',
              title: parsedPage.title,
              message: 'Page contained too little readable text.',
            });
            continue;
          }

          const wordCount = parsedPage.body.split(/\s+/).filter(Boolean).length;
          const doc: SearchDocument = {
            id: createIdFromUrl(finalUrl),
            url: finalUrl,
            domain: safeDomainFromUrl(finalUrl),
            title: parsedPage.title,
            headings: parsedPage.headings,
            body: parsedPage.body,
            summary: parsedPage.summary,
            category,
            outlinks: parsedPage.links,
            source: 'crawled',
            indexedAt: new Date().toISOString(),
          };

          const result = engine.upsertDocument(doc);
          if (result.status === 'indexed') pagesIndexed += 1;
          else pagesUpdated += 1;

          outcomes.push({
            url: finalUrl,
            status: result.status,
            title: parsedPage.title,
            wordCount,
            linksFound: parsedPage.links.length,
          });

          if (item.depth < maxDepth) {
            for (const link of parsedPage.links) {
              if (visited.has(link)) continue;
              if (sameDomainOnly && safeDomainFromUrl(link) !== seedDomain) continue;
              queue.push({ url: link, depth: item.depth + 1 });
              if (queue.length > 60) break;
            }
          }

          // Small politeness delay between fetches
          if (queue.length > 0 && outcomes.length < maxPages) {
            await new Promise((resolve) => setTimeout(resolve, 180));
          }
        } catch (err) {
          outcomes.push({
            url: canonical,
            status: 'error',
            message: err instanceof Error ? err.message : 'Failed to fetch page.',
          });
        }
      }

      if (pagesIndexed > 0 || pagesUpdated > 0) {
        saveCorpusToDisk(engine.getAllDocuments());
      }

      const payload: CrawlResponse = {
        seedUrl: normalizedSeed,
        pagesAttempted: outcomes.length,
        pagesIndexed,
        pagesUpdated,
        durationMs: Math.round(performance.now() - startedAt),
        outcomes,
        stats: engine.getStats(),
      };
      res.json(payload);
    } finally {
      crawlInFlight = false;
    }
  });

  app.get('/api/graph', (_req, res) => {
    res.json(engine.getLinkGraph());
  });

  app.post('/api/reset', (_req, res) => {
    engine.replaceCorpus(SEED_CORPUS);
    saveCorpusToDisk(engine.getAllDocuments());
    res.json({ reset: true, stats: engine.getStats(), config: engine.getConfig() });
  });

  // 404 handler for unknown API routes
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, '..', 'dist');
    const localDistDir = path.resolve(__dirname, 'dist');
    const resolvedDist = fs.existsSync(localDistDir) ? localDistDir : distDir;
    app.use(express.static(resolvedDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(resolvedDist, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Kestrel Search server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
