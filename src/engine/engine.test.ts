import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrBlockedIp, parseHtmlDocument, validateCrawlUrlFormat } from './crawler';
import { computePageRank } from './pagerank';
import { parseQuery } from './queryParser';
import { SearchEngine } from './searchEngine';
import { SEED_CORPUS } from './seedCorpus';
import { buildSnippet } from './snippet';
import { porterStem, tokenizeForIndex, traceTokens } from './tokenizer';
import { editDistance, PrefixTrie } from './trie';
import type { SearchDocument } from './types';

test('porter stemmer collapses common English inflections', () => {
  assert.equal(porterStem('searching'), porterStem('searched'));
  assert.equal(porterStem('ranking'), porterStem('ranked'));
  assert.equal(porterStem('indexes'), porterStem('indexed'));
  assert.equal(porterStem('queries'), porterStem('query'));
  assert.equal(porterStem('algorithms'), porterStem('algorithm'));
});

test('tokenizer removes stopwords and preserves positions', () => {
  const traces = traceTokens('The quick brown fox jumps over the lazy dog');
  assert.equal(traces.length, 9);
  assert.equal(traces[0].isStopword, true);
  assert.equal(traces[1].normalized, 'quick');
  assert.equal(traces[1].position, 1);

  const indexed = tokenizeForIndex('The quick brown fox');
  assert.deepEqual(
    indexed.map((t) => t.term),
    ['quick', 'brown', 'fox']
  );
  assert.equal(indexed[0].position, 1);
});

test('query parser supports phrases, boolean operators, exclusions, and field filters', () => {
  const parsed = parseQuery('"inverted index" AND (bm25 OR tfidf) -database site:wiki-ir.org title:ranking');
  assert.equal(parsed.phrases.length, 1);
  assert.deepEqual(parsed.phrases[0], ['invert', 'index']);
  assert.deepEqual(parsed.siteFilters, ['wiki-ir.org']);
  assert.ok(parsed.excludedTerms.includes('databas'));
  assert.ok(parsed.titleTerms.includes('rank'));
  assert.ok(parsed.ast !== null);
});

test('PageRank probabilities sum to ~1 and reward authority nodes', () => {
  const docs: SearchDocument[] = [
    {
      id: 'a', url: 'https://example.org/a', domain: 'example.org', title: 'Hub A',
      headings: [], body: 'links to hub', summary: '', category: 'Test',
      outlinks: ['https://example.org/target'], source: 'seed', indexedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'b', url: 'https://example.org/b', domain: 'example.org', title: 'Hub B',
      headings: [], body: 'links to hub', summary: '', category: 'Test',
      outlinks: ['https://example.org/target'], source: 'seed', indexedAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'c', url: 'https://example.org/target', domain: 'example.org', title: 'Authority',
      headings: [], body: 'dangling node', summary: '', category: 'Test',
      outlinks: [], source: 'seed', indexedAt: '2026-01-01T00:00:00Z',
    },
  ];

  const pr = computePageRank(docs, { dampingFactor: 0.85 });
  assert.equal(pr.converged, true);
  let sum = 0;
  for (const val of pr.scores.values()) sum += val;
  assert.ok(Math.abs(sum - 1.0) < 1e-4, `Expected PageRank sum ~1, got ${sum}`);
  assert.ok((pr.scores.get('c') ?? 0) > (pr.scores.get('a') ?? 0));
});

test('SearchEngine ranks exact matches first and supports phrase/site/NOT filters', () => {
  const engine = new SearchEngine(SEED_CORPUS);

  const bm25Res = engine.search('bm25');
  assert.ok(bm25Res.totalMatches > 0);
  assert.equal(bm25Res.results[0].docId, 'doc-bm25');
  assert.ok(bm25Res.results[0].score.bm25Total > 0);

  const phraseRes = engine.search('"inverted index"');
  assert.ok(phraseRes.totalMatches > 0);
  assert.ok(phraseRes.results[0].score.phraseBonus > 0);

  const siteRes = engine.search('site:systems.dev cache');
  assert.ok(siteRes.totalMatches > 0);
  assert.ok(siteRes.results.every((r) => r.domain === 'systems.dev'));

  const notRes = engine.search('bloom -lsm');
  assert.ok(notRes.results.every((r) => r.docId !== 'doc-lsm'));
});

test('SearchEngine spell checker suggests correction for typos', () => {
  const engine = new SearchEngine(SEED_CORPUS);
  const res = engine.search('paggerank');
  assert.equal(res.didYouMean, 'pagerank');
});

test('SearchEngine live upsert and delete update index and PageRank immediately', () => {
  const engine = new SearchEngine(SEED_CORPUS);
  const before = engine.getStats().totalDocs;

  engine.upsertDocument({
    id: 'custom-1',
    url: 'https://test.dev/quantum-trie',
    domain: 'test.dev',
    title: 'Quantum Trie Indexing',
    headings: ['Superposed Prefix Trees'],
    body: 'Quantum trie indexing explores prefix trees for ultra-fast autocomplete retrieval in search engines.',
    summary: 'Quantum trie indexing guide.',
    category: 'Algorithms',
    outlinks: ['https://wiki-ir.org/inverted-index'],
    source: 'custom',
    indexedAt: new Date().toISOString(),
  });

  assert.equal(engine.getStats().totalDocs, before + 1);
  const searchRes = engine.search('quantum trie');
  assert.equal(searchRes.results[0].docId, 'custom-1');

  const deleted = engine.deleteDocument('custom-1');
  assert.equal(deleted, true);
  assert.equal(engine.getStats().totalDocs, before);
});

test('PrefixTrie and editDistance work accurately', () => {
  const trie = new PrefixTrie();
  trie.insert('pagerank', 10);
  trie.insert('pagination', 4);
  trie.insert('parsing', 7);
  const suggestions = trie.suggest('pag', 3);
  assert.deepEqual(suggestions, ['pagerank', 'pagination']);

  assert.equal(editDistance('pagerank', 'paggerank'), 1);
  assert.equal(editDistance('search', 'saerch'), 1);
});

test('snippet builder highlights query terms as safe structured segments', () => {
  const segments = buildSnippet(
    'Okapi BM25 scores documents using inverse document frequency and term saturation.',
    '',
    ['bm25', 'document'],
    120
  );
  assert.ok(segments.some((s) => s.highlighted && s.text.toLowerCase() === 'bm25'));
  assert.ok(segments.some((s) => s.highlighted && s.text.toLowerCase() === 'document'));
  assert.ok(segments.every((s) => !s.text.includes('<mark>')));
});

test('HTML parser strips scripts and extracts title, headings, body, and links', () => {
  const html = `
    <html>
      <head>
        <title>Test &amp; Guide</title>
        <meta name="description" content="Sample description here" />
        <script>alert('evil')</script>
        <style>body { color: red; }</style>
      </head>
      <body>
        <main>
          <h1>Main Heading</h1>
          <p>Clean readable body paragraph explaining inverted indexes and ranking algorithms in detail for search engines.</p>
          <a href="/next">Next Page</a>
          <a href="javascript:alert(1)">Bad Link</a>
        </main>
      </body>
    </html>
  `;
  const parsed = parseHtmlDocument(html, 'https://docs.example.org/start');
  assert.equal(parsed.title, 'Test & Guide');
  assert.equal(parsed.summary, 'Sample description here');
  assert.deepEqual(parsed.headings, ['Main Heading']);
  assert.ok(!parsed.body.includes('alert'));
  assert.deepEqual(parsed.links, ['https://docs.example.org/next']);
});

test('SSRF guards block local, private, metadata, and unsafe scheme URLs', () => {
  assert.equal(isPrivateOrBlockedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrBlockedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrBlockedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrBlockedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrBlockedIp('::1'), true);
  assert.equal(isPrivateOrBlockedIp('93.184.216.34'), false);

  assert.equal(validateCrawlUrlFormat('http://localhost:3000').valid, false);
  assert.equal(validateCrawlUrlFormat('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateCrawlUrlFormat('file:///etc/passwd').valid, false);
  assert.equal(validateCrawlUrlFormat('javascript:alert(1)').valid, false);
  assert.equal(validateCrawlUrlFormat('https://example.org/article').valid, true);
});
