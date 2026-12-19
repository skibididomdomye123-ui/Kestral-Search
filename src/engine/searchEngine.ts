import { computePageRank } from './pagerank';
import { parseQuery } from './queryParser';
import { buildSnippet } from './snippet';
import {
  extractUrlTokens,
  normalizeUrl,
  porterStem,
  safeDomainFromUrl,
  tokenizeForIndex,
  traceTokens,
} from './tokenizer';
import { findSpellingCorrection, PrefixTrie } from './trie';
import {
  DEFAULT_RANK_CONFIG,
  type CorpusStats,
  type DocumentDetail,
  type FieldName,
  type IndexTermEntry,
  type LinkGraphData,
  type PageRankResult,
  type Posting,
  type QueryNode,
  type RankConfig,
  type SearchDocument,
  type SearchResponse,
  type SearchResultItem,
  type SortMode,
  type TermScoreDetail,
} from './types';

interface TermBucket {
  postings: Map<string, Posting>;
  sampleForms: Map<string, number>;
  totalTf: number;
}

interface ForwardRecord {
  doc: SearchDocument;
  wordCount: number;
  bodyTokensLength: number;
  termFrequencies: Map<string, number>;
  phrasePositions: Map<string, number[]>; // includes stopwords for exact phrases
  titlePhrasePositions: Map<string, number[]>;
}

function emptyFieldCounts(): Record<FieldName, number> {
  return { title: 0, headings: 0, body: 0, url: 0 };
}

export class SearchEngine {
  private docs = new Map<string, SearchDocument>();
  private forward = new Map<string, ForwardRecord>();
  private inverted = new Map<string, TermBucket>();
  private rawVocab = new Map<string, number>();
  private trie = new PrefixTrie();
  private pageRank: PageRankResult = {
    scores: new Map(),
    iterations: [],
    converged: true,
    dampingFactor: DEFAULT_RANK_CONFIG.dampingFactor,
    inlinks: new Map(),
    outlinks: new Map(),
  };
  private config: RankConfig = { ...DEFAULT_RANK_CONFIG };
  private avgDocLength = 1;
  private totalWords = 0;
  private totalPostings = 0;
  private totalLinks = 0;
  private lastIndexedAt = new Date().toISOString();

  constructor(initialDocs: SearchDocument[] = [], config: Partial<RankConfig> = {}) {
    this.config = { ...DEFAULT_RANK_CONFIG, ...config };
    this.replaceCorpus(initialDocs);
  }

  getConfig(): RankConfig {
    return { ...this.config };
  }

  updateConfig(partial: Partial<RankConfig>): RankConfig {
    const next: RankConfig = { ...this.config };
    if (typeof partial.k1 === 'number' && Number.isFinite(partial.k1)) {
      next.k1 = Math.min(3.5, Math.max(0.1, partial.k1));
    }
    if (typeof partial.b === 'number' && Number.isFinite(partial.b)) {
      next.b = Math.min(1.0, Math.max(0.0, partial.b));
    }
    if (typeof partial.titleBoost === 'number' && Number.isFinite(partial.titleBoost)) {
      next.titleBoost = Math.min(8.0, Math.max(0.0, partial.titleBoost));
    }
    if (typeof partial.headingBoost === 'number' && Number.isFinite(partial.headingBoost)) {
      next.headingBoost = Math.min(6.0, Math.max(0.0, partial.headingBoost));
    }
    if (typeof partial.urlBoost === 'number' && Number.isFinite(partial.urlBoost)) {
      next.urlBoost = Math.min(5.0, Math.max(0.0, partial.urlBoost));
    }
    if (typeof partial.phraseBoost === 'number' && Number.isFinite(partial.phraseBoost)) {
      next.phraseBoost = Math.min(8.0, Math.max(0.0, partial.phraseBoost));
    }
    if (typeof partial.pageRankWeight === 'number' && Number.isFinite(partial.pageRankWeight)) {
      next.pageRankWeight = Math.min(80.0, Math.max(0.0, partial.pageRankWeight));
    }
    const dampingChanged =
      typeof partial.dampingFactor === 'number' &&
      Number.isFinite(partial.dampingFactor) &&
      Math.abs(Math.min(0.99, Math.max(0.1, partial.dampingFactor)) - this.config.dampingFactor) > 1e-4;

    if (typeof partial.dampingFactor === 'number' && Number.isFinite(partial.dampingFactor)) {
      next.dampingFactor = Math.min(0.99, Math.max(0.1, partial.dampingFactor));
    }

    this.config = next;
    if (dampingChanged) {
      this.recomputePageRank();
    }
    return this.getConfig();
  }

  replaceCorpus(documents: SearchDocument[]): void {
    this.docs.clear();
    for (const doc of documents) {
      const normalized = normalizeUrl(doc.url);
      this.docs.set(doc.id, {
        ...doc,
        url: normalized,
        domain: doc.domain || safeDomainFromUrl(normalized),
      });
    }
    this.rebuildIndex();
  }

  upsertDocument(doc: SearchDocument): { status: 'indexed' | 'updated'; doc: SearchDocument } {
    const normalizedUrl = normalizeUrl(doc.url);
    let existingId: string | null = null;
    for (const [id, existing] of this.docs.entries()) {
      if (id === doc.id || normalizeUrl(existing.url) === normalizedUrl) {
        existingId = id;
        break;
      }
    }

    const finalDoc: SearchDocument = {
      ...doc,
      id: existingId ?? doc.id,
      url: normalizedUrl,
      domain: safeDomainFromUrl(normalizedUrl),
      indexedAt: doc.indexedAt || new Date().toISOString(),
    };

    this.docs.set(finalDoc.id, finalDoc);
    this.rebuildIndex();
    return { status: existingId ? 'updated' : 'indexed', doc: finalDoc };
  }

  deleteDocument(id: string): boolean {
    if (!this.docs.has(id)) return false;
    this.docs.delete(id);
    this.rebuildIndex();
    return true;
  }

  getAllDocuments(): SearchDocument[] {
    return Array.from(this.docs.values());
  }

  private recomputePageRank(): void {
    const docsList = Array.from(this.docs.values());
    this.pageRank = computePageRank(docsList, {
      dampingFactor: this.config.dampingFactor,
      maxIterations: 60,
      tolerance: 1e-6,
    });
    let links = 0;
    for (const outs of this.pageRank.outlinks.values()) {
      links += outs.length;
    }
    this.totalLinks = links;
  }

  private rebuildIndex(): void {
    this.forward.clear();
    this.inverted.clear();
    this.rawVocab.clear();
    this.trie = new PrefixTrie();
    this.totalWords = 0;
    this.totalPostings = 0;

    let totalBodyLength = 0;

    for (const doc of this.docs.values()) {
      const titleTokens = tokenizeForIndex(doc.title, { removeStopwords: true, stem: true });
      const headingTokens = tokenizeForIndex(doc.headings.join(' '), { removeStopwords: true, stem: true });
      const bodyTokens = tokenizeForIndex(doc.body, { removeStopwords: true, stem: true });
      const urlStems = extractUrlTokens(doc.url);

      // Positional map including stopwords for exact phrase matching
      const phrasePositions = new Map<string, number[]>();
      const bodyTraces = traceTokens(doc.body);
      for (const t of bodyTraces) {
        const key = t.isStopword ? t.normalized : t.stem;
        let arr = phrasePositions.get(key);
        if (!arr) {
          arr = [];
          phrasePositions.set(key, arr);
        }
        arr.push(t.position);
        if (!t.isStopword && t.normalized.length >= 2 && !/^\d+$/.test(t.normalized)) {
          this.rawVocab.set(t.normalized, (this.rawVocab.get(t.normalized) ?? 0) + 1);
          this.trie.insert(t.normalized, 1);
        }
      }

      const titlePhrasePositions = new Map<string, number[]>();
      const titleTraces = traceTokens(doc.title);
      for (const t of titleTraces) {
        const key = t.isStopword ? t.normalized : t.stem;
        let arr = titlePhrasePositions.get(key);
        if (!arr) {
          arr = [];
          titlePhrasePositions.set(key, arr);
        }
        arr.push(t.position);
        if (!t.isStopword && t.normalized.length >= 2) {
          this.rawVocab.set(t.normalized, (this.rawVocab.get(t.normalized) ?? 0) + 3);
          this.trie.insert(t.normalized, 4);
        }
      }

      // Insert 2-word title bigrams into Trie for richer autocomplete
      for (let i = 0; i + 1 < titleTraces.length; i++) {
        if (!titleTraces[i].isStopword && titleTraces[i].normalized.length >= 2) {
          this.trie.insert(`${titleTraces[i].normalized} ${titleTraces[i + 1].normalized}`, 3);
        }
      }

      const termFreqs = new Map<string, number>();
      const ensurePosting = (term: string, rawForm?: string): Posting => {
        let bucket = this.inverted.get(term);
        if (!bucket) {
          bucket = { postings: new Map(), sampleForms: new Map(), totalTf: 0 };
          this.inverted.set(term, bucket);
        }
        if (rawForm && rawForm.length >= 2) {
          bucket.sampleForms.set(rawForm, (bucket.sampleForms.get(rawForm) ?? 0) + 1);
        }
        let posting = bucket.postings.get(doc.id);
        if (!posting) {
          posting = {
            docId: doc.id,
            tf: 0,
            positions: [],
            fieldCounts: emptyFieldCounts(),
          };
          bucket.postings.set(doc.id, posting);
          this.totalPostings += 1;
        }
        return posting;
      };

      for (const tok of titleTokens) {
        const p = ensurePosting(tok.term, tok.raw);
        p.fieldCounts.title += 1;
        p.tf += 1;
        this.inverted.get(tok.term)!.totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }

      for (const tok of headingTokens) {
        const p = ensurePosting(tok.term, tok.raw);
        p.fieldCounts.headings += 1;
        p.tf += 1;
        this.inverted.get(tok.term)!.totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }

      for (const tok of bodyTokens) {
        const p = ensurePosting(tok.term, tok.raw);
        p.fieldCounts.body += 1;
        p.positions.push(tok.position);
        p.tf += 1;
        this.inverted.get(tok.term)!.totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }

      for (const urlStem of urlStems) {
        const p = ensurePosting(urlStem);
        p.fieldCounts.url += 1;
        this.inverted.get(urlStem)!.totalTf += 1;
      }

      const wordCount = bodyTraces.length;
      this.totalWords += wordCount;
      totalBodyLength += Math.max(1, bodyTokens.length);

      this.forward.set(doc.id, {
        doc,
        wordCount,
        bodyTokensLength: Math.max(1, bodyTokens.length),
        termFrequencies: termFreqs,
        phrasePositions,
        titlePhrasePositions,
      });
    }

    this.avgDocLength = this.docs.size > 0 ? totalBodyLength / this.docs.size : 1;
    this.lastIndexedAt = new Date().toISOString();
    this.recomputePageRank();
  }

  private matchesPhrase(docId: string, phraseTerms: string[], field?: 'title' | 'body'): boolean {
    if (phraseTerms.length === 0) return false;
    const record = this.forward.get(docId);
    if (!record) return false;

    const maps: Map<string, number[]>[] =
      field === 'title'
        ? [record.titlePhrasePositions]
        : field === 'body'
        ? [record.phrasePositions]
        : [record.titlePhrasePositions, record.phrasePositions];

    for (const posMap of maps) {
      const firstPositions = posMap.get(phraseTerms[0]);
      if (!firstPositions || firstPositions.length === 0) continue;

      if (phraseTerms.length === 1) return true;

      for (const startPos of firstPositions) {
        let matched = true;
        for (let offset = 1; offset < phraseTerms.length; offset++) {
          const nextPositions = posMap.get(phraseTerms[offset]);
          if (!nextPositions || !nextPositions.includes(startPos + offset)) {
            matched = false;
            break;
          }
        }
        if (matched) return true;
      }
    }

    return false;
  }

  private evalNode(node: QueryNode, universe: Set<string>): Set<string> {
    switch (node.type) {
      case 'term': {
        const bucket = this.inverted.get(node.value);
        if (!bucket) return new Set();
        const matches = new Set<string>();
        for (const [docId, posting] of bucket.postings.entries()) {
          if (node.field === 'title' && posting.fieldCounts.title === 0) continue;
          if (node.field === 'body' && posting.fieldCounts.body === 0) continue;
          matches.add(docId);
        }
        return matches;
      }
      case 'phrase': {
        const matches = new Set<string>();
        for (const docId of universe) {
          if (this.matchesPhrase(docId, node.terms, node.field)) {
            matches.add(docId);
          }
        }
        return matches;
      }
      case 'filter': {
        const matches = new Set<string>();
        for (const docId of universe) {
          const doc = this.docs.get(docId);
          if (!doc) continue;
          if (node.key === 'site') {
            if (doc.domain === node.value || doc.domain.endsWith('.' + node.value) || doc.domain.includes(node.value)) {
              matches.add(docId);
            }
          } else if (node.key === 'category') {
            if (doc.category.toLowerCase().includes(node.value)) {
              matches.add(docId);
            }
          }
        }
        return matches;
      }
      case 'not': {
        const excluded = this.evalNode(node.operand, universe);
        const result = new Set<string>();
        for (const id of universe) {
          if (!excluded.has(id)) result.add(id);
        }
        return result;
      }
      case 'and': {
        const left = this.evalNode(node.left, universe);
        const right = this.evalNode(node.right, universe);
        const result = new Set<string>();
        for (const id of left) {
          if (right.has(id)) result.add(id);
        }
        return result;
      }
      case 'or': {
        const left = this.evalNode(node.left, universe);
        const right = this.evalNode(node.right, universe);
        const result = new Set<string>(left);
        for (const id of right) result.add(id);
        return result;
      }
    }
  }

  private computeIdf(df: number, totalDocs: number): number {
    if (totalDocs === 0) return 0;
    // Lucene/Okapi BM25 non-negative smoothed IDF
    return Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
  }

  search(
    rawQuery: string,
    options: { category?: string | null; sort?: SortMode; configOverride?: Partial<RankConfig>; limit?: number } = {}
  ): SearchResponse {
    const startMs = performance.now();
    const parsed = parseQuery(rawQuery);
    const activeConfig: RankConfig = options.configOverride
      ? { ...this.config, ...options.configOverride }
      : this.config;
    const sort: SortMode = options.sort ?? 'relevance';
    const activeCategory = options.category && options.category !== 'All' ? options.category : null;
    const limit = Math.min(100, Math.max(1, options.limit ?? 50));

    const universe = new Set<string>(this.docs.keys());

    if (!parsed.ast) {
      return {
        query: rawQuery,
        parsed,
        executionMs: Number((performance.now() - startMs).toFixed(2)),
        totalMatches: 0,
        results: [],
        didYouMean: null,
        categories: this.getCategoryCounts(),
        activeCategory,
        sort,
        rankConfig: activeConfig,
      };
    }

    const matchingIds = this.evalNode(parsed.ast, universe);
    const totalDocs = this.docs.size;

    // Collect category counts across matched docs (before activeCategory filter)
    const matchedCatCounts = new Map<string, number>();
    for (const docId of matchingIds) {
      const doc = this.docs.get(docId)!;
      matchedCatCounts.set(doc.category, (matchedCatCounts.get(doc.category) ?? 0) + 1);
    }

    const rawResults: SearchResultItem[] = [];
    const { k1, b, titleBoost, headingBoost, urlBoost, phraseBoost, pageRankWeight } = activeConfig;

    for (const docId of matchingIds) {
      const doc = this.docs.get(docId)!;
      if (activeCategory && doc.category.toLowerCase() !== activeCategory.toLowerCase()) {
        continue;
      }
      const record = this.forward.get(docId)!;
      const docLength = record.bodyTokensLength;
      const lengthNorm = 1 - b + b * (docLength / this.avgDocLength);

      let bm25Total = 0;
      const termDetails: TermScoreDetail[] = [];

      for (let i = 0; i < parsed.positiveTerms.length; i++) {
        const term = parsed.positiveTerms[i];
        const rawTerm = parsed.rawPositiveTerms[i] ?? term;
        const bucket = this.inverted.get(term);
        if (!bucket) continue;
        const posting = bucket.postings.get(docId);
        if (!posting) continue;

        const df = bucket.postings.size;
        const idf = this.computeIdf(df, totalDocs);
        const weightedTf =
          posting.fieldCounts.body +
          posting.fieldCounts.title * titleBoost +
          posting.fieldCounts.headings * headingBoost +
          posting.fieldCounts.url * urlBoost;

        const bm25Term = weightedTf > 0 ? idf * ((weightedTf * (k1 + 1)) / (weightedTf + k1 * lengthNorm)) : 0;
        bm25Total += bm25Term;

        termDetails.push({
          term,
          rawTerm,
          tf: posting.tf,
          weightedTf: Number(weightedTf.toFixed(2)),
          df,
          idf: Number(idf.toFixed(4)),
          bm25: Number(bm25Term.toFixed(4)),
          fieldHits: { ...posting.fieldCounts },
        });
      }

      let phraseBonus = 0;
      const matchedPhrases: string[] = [];
      for (const phrase of parsed.phrases) {
        if (this.matchesPhrase(docId, phrase)) {
          phraseBonus += phraseBoost;
          matchedPhrases.push(phrase.join(' '));
        }
      }

      const pageRankRaw = this.pageRank.scores.get(docId) ?? (totalDocs > 0 ? 1 / totalDocs : 0);
      const pageRankContribution = pageRankRaw * pageRankWeight;
      const totalScore = bm25Total + phraseBonus + pageRankContribution;

      const highlightStems = [...parsed.positiveTerms];
      for (const p of parsed.phrases) {
        highlightStems.push(...p);
      }

      rawResults.push({
        docId,
        url: doc.url,
        domain: doc.domain,
        title: doc.title,
        category: doc.category,
        source: doc.source,
        indexedAt: doc.indexedAt,
        wordCount: record.wordCount,
        inlinksCount: this.pageRank.inlinks.get(docId)?.length ?? 0,
        outlinksCount: this.pageRank.outlinks.get(docId)?.length ?? 0,
        pageRank: Number(pageRankRaw.toFixed(5)),
        snippet: buildSnippet(doc.body, doc.summary, highlightStems),
        score: {
          bm25Total: Number(bm25Total.toFixed(4)),
          phraseBonus: Number(phraseBonus.toFixed(4)),
          pageRankRaw: Number(pageRankRaw.toFixed(5)),
          pageRankContribution: Number(pageRankContribution.toFixed(4)),
          totalScore: Number(totalScore.toFixed(4)),
          docLength,
          avgDocLength: Number(this.avgDocLength.toFixed(1)),
          lengthNorm: Number(lengthNorm.toFixed(3)),
          termDetails,
          matchedPhrases,
        },
      });
    }

    // Sorting
    rawResults.sort((a, bItem) => {
      if (sort === 'pagerank') {
        return bItem.pageRank - a.pageRank || bItem.score.totalScore - a.score.totalScore;
      }
      if (sort === 'bm25') {
        return bItem.score.bm25Total - a.score.bm25Total || bItem.pageRank - a.pageRank;
      }
      if (sort === 'newest') {
        return new Date(bItem.indexedAt).getTime() - new Date(a.indexedAt).getTime();
      }
      return bItem.score.totalScore - a.score.totalScore || bItem.pageRank - a.pageRank;
    });

    // Spell-check suggestion for misspelled bare words (when low results or unknown term)
    let didYouMean: string | null = null;
    if (parsed.raw && !parsed.raw.includes('"')) {
      const tokens = parsed.raw.split(/\s+/);
      let corrected = false;
      const suggestedParts = tokens.map((tok) => {
        if (/^(AND|OR|NOT)$/i.test(tok) || /^(site|title|category|body):/i.test(tok) || tok.startsWith('-')) {
          return tok;
        }
        const cleaned = tok.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '').toLowerCase();
        if (!cleaned || cleaned.length < 3) return tok;
        const stemmed = porterStem(cleaned);
        if (this.rawVocab.has(cleaned) || this.inverted.has(stemmed)) {
          return tok;
        }
        const replacement = findSpellingCorrection(cleaned, this.rawVocab);
        if (replacement) {
          corrected = true;
          return replacement;
        }
        return tok;
      });
      if (corrected) {
        const candidate = suggestedParts.join(' ');
        if (candidate.toLowerCase() !== parsed.raw.toLowerCase()) {
          didYouMean = candidate;
        }
      }
    }

    const categories = Array.from(matchedCatCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, bItem) => bItem.count - a.count || a.name.localeCompare(bItem.name));

    const executionMs = Number((performance.now() - startMs).toFixed(2));

    return {
      query: rawQuery,
      parsed,
      executionMs,
      totalMatches: rawResults.length,
      results: rawResults.slice(0, limit),
      didYouMean,
      categories,
      activeCategory,
      sort,
      rankConfig: activeConfig,
    };
  }

  suggest(prefix: string, limit = 6): string[] {
    const trimmed = prefix.trim();
    if (!trimmed) return [];
    const lastSpace = trimmed.lastIndexOf(' ');
    if (lastSpace === -1) {
      return this.trie.suggest(trimmed, limit);
    }
    // Try full phrase first, then last-word completion preserving prefix
    const fullMatches = this.trie.suggest(trimmed, limit);
    if (fullMatches.length >= 3) return fullMatches;

    const head = trimmed.slice(0, lastSpace + 1);
    const tail = trimmed.slice(lastSpace + 1);
    const tailMatches = this.trie.suggest(tail, limit).map((m) => head + m);
    return Array.from(new Set([...fullMatches, ...tailMatches])).slice(0, limit);
  }

  getStats(): CorpusStats {
    const totalDocs = this.docs.size;
    const topTerms = Array.from(this.inverted.entries())
      .map(([term, bucket]) => ({
        term,
        sampleForm: this.pickSampleForm(bucket),
        df: bucket.postings.size,
        totalTf: bucket.totalTf,
        idf: Number(this.computeIdf(bucket.postings.size, totalDocs).toFixed(4)),
      }))
      .sort((a, b) => b.totalTf - a.totalTf || b.df - a.df)
      .slice(0, 14);

    return {
      totalDocs,
      totalTerms: this.inverted.size,
      totalPostings: this.totalPostings,
      totalLinks: this.totalLinks,
      totalWords: this.totalWords,
      avgDocLength: Number(this.avgDocLength.toFixed(1)),
      categories: this.getCategoryCounts(),
      topTerms,
      lastIndexedAt: this.lastIndexedAt,
      pageRankIterations: this.pageRank.iterations.length,
      pageRankConverged: this.pageRank.converged,
    };
  }

  private getCategoryCounts(): { name: string; count: number }[] {
    const counts = new Map<string, number>();
    for (const doc of this.docs.values()) {
      counts.set(doc.category, (counts.get(doc.category) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  private pickSampleForm(bucket: TermBucket): string {
    let best = '';
    let bestCount = -1;
    for (const [form, count] of bucket.sampleForms.entries()) {
      if (count > bestCount) {
        bestCount = count;
        best = form;
      }
    }
    return best;
  }

  getTerms(filter = '', limit = 60): { terms: Omit<IndexTermEntry, 'postings'>[]; total: number } {
    const q = filter.trim().toLowerCase();
    const totalDocs = this.docs.size;
    const all = Array.from(this.inverted.entries())
      .map(([term, bucket]) => ({
        term,
        sampleForms: Array.from(bucket.sampleForms.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([form]) => form),
        df: bucket.postings.size,
        totalTf: bucket.totalTf,
        idf: Number(this.computeIdf(bucket.postings.size, totalDocs).toFixed(4)),
      }))
      .filter((entry) => {
        if (!q) return true;
        return entry.term.includes(q) || entry.sampleForms.some((f) => f.includes(q));
      })
      .sort((a, b) => b.df - a.df || b.totalTf - a.totalTf || a.term.localeCompare(b.term));

    return { terms: all.slice(0, limit), total: all.length };
  }

  getPostingList(rawTerm: string): (IndexTermEntry & {
    enrichedPostings: (Posting & { title: string; domain: string; url: string; category: string })[];
  }) | null {
    const normalized = rawTerm.trim().toLowerCase();
    const stemmed = porterStem(normalized);
    const key = this.inverted.has(normalized) ? normalized : this.inverted.has(stemmed) ? stemmed : null;
    if (!key) return null;

    const bucket = this.inverted.get(key)!;
    const postings = Array.from(bucket.postings.values()).sort((a, b) => b.tf - a.tf);
    const enrichedPostings = postings
      .map((p) => {
        const doc = this.docs.get(p.docId);
        if (!doc) return null;
        return {
          ...p,
          title: doc.title,
          domain: doc.domain,
          url: doc.url,
          category: doc.category,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return {
      term: key,
      sampleForms: Array.from(bucket.sampleForms.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([form]) => form),
      df: postings.length,
      totalTf: bucket.totalTf,
      idf: Number(this.computeIdf(postings.length, this.docs.size).toFixed(4)),
      postings,
      enrichedPostings,
    };
  }

  getDocumentDetail(id: string): DocumentDetail | null {
    const doc = this.docs.get(id);
    if (!doc) return null;
    const record = this.forward.get(id)!;
    const inIds = this.pageRank.inlinks.get(id) ?? [];
    const outIds = this.pageRank.outlinks.get(id) ?? [];

    const topTerms = Array.from(record.termFrequencies.entries())
      .map(([term, tf]) => {
        const bucket = this.inverted.get(term);
        return {
          term,
          sampleForm: bucket ? this.pickSampleForm(bucket) : term,
          tf,
        };
      })
      .sort((a, b) => b.tf - a.tf)
      .slice(0, 12);

    return {
      ...doc,
      wordCount: record.wordCount,
      pageRank: Number((this.pageRank.scores.get(id) ?? 0).toFixed(5)),
      inlinkDocs: inIds
        .map((inId) => this.docs.get(inId))
        .filter((d): d is SearchDocument => Boolean(d))
        .map((d) => ({ id: d.id, title: d.title, domain: d.domain, url: d.url })),
      outlinkDocs: outIds
        .map((outId) => this.docs.get(outId))
        .filter((d): d is SearchDocument => Boolean(d))
        .map((d) => ({ id: d.id, title: d.title, domain: d.domain, url: d.url })),
      topTerms,
    };
  }

  getDocumentSummaries(): {
    id: string;
    url: string;
    domain: string;
    title: string;
    category: string;
    source: SearchDocument['source'];
    wordCount: number;
    inlinks: number;
    outlinks: number;
    pageRank: number;
    indexedAt: string;
  }[] {
    return Array.from(this.docs.values())
      .map((doc) => ({
        id: doc.id,
        url: doc.url,
        domain: doc.domain,
        title: doc.title,
        category: doc.category,
        source: doc.source,
        wordCount: this.forward.get(doc.id)?.wordCount ?? 0,
        inlinks: this.pageRank.inlinks.get(doc.id)?.length ?? 0,
        outlinks: this.pageRank.outlinks.get(doc.id)?.length ?? 0,
        pageRank: Number((this.pageRank.scores.get(doc.id) ?? 0).toFixed(5)),
        indexedAt: doc.indexedAt,
      }))
      .sort((a, b) => b.pageRank - a.pageRank || a.title.localeCompare(b.title));
  }

  getLinkGraph(): LinkGraphData {
    const nodes = Array.from(this.docs.values())
      .map((doc) => ({
        id: doc.id,
        title: doc.title,
        domain: doc.domain,
        category: doc.category,
        pageRank: Number((this.pageRank.scores.get(doc.id) ?? 0).toFixed(5)),
        inlinks: this.pageRank.inlinks.get(doc.id)?.length ?? 0,
        outlinks: this.pageRank.outlinks.get(doc.id)?.length ?? 0,
        source: doc.source,
      }))
      .sort((a, b) => b.pageRank - a.pageRank);

    const edges: { source: string; target: string }[] = [];
    for (const [srcId, targets] of this.pageRank.outlinks.entries()) {
      for (const targetId of targets) {
        edges.push({ source: srcId, target: targetId });
      }
    }

    return {
      nodes,
      edges,
      iterations: this.pageRank.iterations,
      dampingFactor: this.pageRank.dampingFactor,
      converged: this.pageRank.converged,
    };
  }
}
