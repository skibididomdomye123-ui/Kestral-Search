import { porterStem, tokenizeForIndex } from './tokenizer';
import type { ParsedQuery, QueryNode } from './types';

type TokenKind = 'WORD' | 'PHRASE' | 'AND' | 'OR' | 'NOT' | 'MINUS' | 'LPAREN' | 'RPAREN' | 'FIELD';

interface LexToken {
  kind: TokenKind;
  value: string;
  key?: string;
}

function lexQuery(input: string): LexToken[] {
  const tokens: LexToken[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ kind: 'LPAREN', value: '(' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RPAREN', value: ')' });
      i += 1;
      continue;
    }

    // Quoted exact phrase
    if (ch === '"') {
      let j = i + 1;
      let buf = '';
      while (j < len && input[j] !== '"') {
        buf += input[j];
        j += 1;
      }
      i = j < len ? j + 1 : j;
      if (buf.trim()) {
        tokens.push({ kind: 'PHRASE', value: buf.trim() });
      }
      continue;
    }

    // Unary minus exclusion (only when preceded by start/whitespace/paren)
    if (ch === '-' && i + 1 < len && !/\s/.test(input[i + 1])) {
      tokens.push({ kind: 'MINUS', value: '-' });
      i += 1;
      continue;
    }

    // Read bare word or field:value
    let j = i;
    while (j < len && !/[\s()"]/.test(input[j])) {
      j += 1;
    }
    const word = input.slice(i, j);
    i = j;

    // Check boolean operators (uppercase only so natural words like "or"/"and" aren't overly aggressive unless clear)
    if (word === 'AND' || word === '&&') {
      tokens.push({ kind: 'AND', value: 'AND' });
      continue;
    }
    if (word === 'OR' || word === '||') {
      tokens.push({ kind: 'OR', value: 'OR' });
      continue;
    }
    if (word === 'NOT') {
      tokens.push({ kind: 'NOT', value: 'NOT' });
      continue;
    }

    const fieldMatch = /^(site|title|category|body):(.+)$/i.exec(word);
    if (fieldMatch) {
      tokens.push({
        kind: 'FIELD',
        key: fieldMatch[1].toLowerCase(),
        value: fieldMatch[2],
      });
      continue;
    }

    tokens.push({ kind: 'WORD', value: word });
  }

  return tokens;
}

function buildStemmedTerm(raw: string): string {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!cleaned) return '';
  return porterStem(cleaned);
}

export function parseQuery(rawInput: string): ParsedQuery {
  const raw = rawInput.trim().slice(0, 300);
  const warnings: string[] = [];
  const lexed = lexQuery(raw);

  const positiveTermsSet = new Set<string>();
  const rawPositiveTermsSet = new Set<string>();
  const phrases: string[][] = [];
  const excludedTermsSet = new Set<string>();
  const siteFilters: string[] = [];
  const categoryFilters: string[] = [];
  const titleTermsSet = new Set<string>();

  if (lexed.length === 0) {
    return {
      raw,
      ast: null,
      positiveTerms: [],
      rawPositiveTerms: [],
      phrases: [],
      excludedTerms: [],
      siteFilters: [],
      categoryFilters: [],
      titleTerms: [],
      warnings: [],
    };
  }

  let cursor = 0;
  const peek = () => lexed[cursor];
  const consume = () => lexed[cursor++];

  function parseOr(): QueryNode | null {
    let left = parseAnd();
    while (peek() && peek()!.kind === 'OR') {
      consume();
      const right = parseAnd();
      if (left && right) {
        left = { type: 'or', left, right };
      } else if (right) {
        left = right;
      }
    }
    return left;
  }

  function parseAnd(): QueryNode | null {
    let left = parseUnary();
    while (peek()) {
      const next = peek()!;
      if (next.kind === 'RPAREN' || next.kind === 'OR') {
        break;
      }
      if (next.kind === 'AND') {
        consume();
      }
      const right = parseUnary();
      if (left && right) {
        left = { type: 'and', left, right };
      } else if (right) {
        left = right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseUnary(negated = false): QueryNode | null {
    const tok = peek();
    if (!tok) return null;

    if (tok.kind === 'NOT' || tok.kind === 'MINUS') {
      consume();
      const operand = parseUnary(true);
      if (!operand) {
        warnings.push('Trailing exclusion operator ignored.');
        return null;
      }
      return { type: 'not', operand };
    }

    if (tok.kind === 'LPAREN') {
      consume();
      const expr = parseOr();
      if (peek() && peek()!.kind === 'RPAREN') {
        consume();
      } else {
        warnings.push('Unclosed parenthesis automatically closed.');
      }
      return expr;
    }

    if (tok.kind === 'PHRASE') {
      consume();
      const phraseTokens = tokenizeForIndex(tok.value, { removeStopwords: false, stem: true });
      const terms = phraseTokens.map((t) => t.term).filter(Boolean);
      if (terms.length === 0) return null;
      if (!negated) {
        phrases.push(terms);
        for (const t of phraseTokens) {
          if (t.raw.length >= 2) {
            positiveTermsSet.add(t.term);
            rawPositiveTermsSet.add(t.raw);
          }
        }
      } else {
        for (const t of terms) excludedTermsSet.add(t);
      }
      return { type: 'phrase', raw: tok.value, terms };
    }

    if (tok.kind === 'FIELD') {
      consume();
      const key = tok.key!;
      const value = tok.value.trim();
      if (key === 'site') {
        const cleanedSite = value.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
        if (!negated) siteFilters.push(cleanedSite);
        return { type: 'filter', key: 'site', value: cleanedSite };
      }
      if (key === 'category') {
        const cat = value.toLowerCase();
        if (!negated) categoryFilters.push(cat);
        return { type: 'filter', key: 'category', value: cat };
      }
      if (key === 'title' || key === 'body') {
        const stemmed = buildStemmedTerm(value);
        if (!stemmed) return null;
        if (!negated) {
          positiveTermsSet.add(stemmed);
          rawPositiveTermsSet.add(value.toLowerCase());
          if (key === 'title') titleTermsSet.add(stemmed);
        } else {
          excludedTermsSet.add(stemmed);
        }
        return { type: 'term', raw: value, value: stemmed, field: key };
      }
      return null;
    }

    if (tok.kind === 'WORD') {
      consume();
      const indexed = tokenizeForIndex(tok.value, { removeStopwords: true, stem: true });
      if (indexed.length === 0) {
        // Handle all-stopword single-word query gracefully
        const fallback = buildStemmedTerm(tok.value);
        if (!fallback) return null;
        if (!negated) {
          positiveTermsSet.add(fallback);
          rawPositiveTermsSet.add(tok.value.toLowerCase());
        } else {
          excludedTermsSet.add(fallback);
        }
        return { type: 'term', raw: tok.value, value: fallback };
      }

      if (indexed.length === 1) {
        const t = indexed[0];
        if (!negated) {
          positiveTermsSet.add(t.term);
          rawPositiveTermsSet.add(t.raw);
        } else {
          excludedTermsSet.add(t.term);
        }
        return { type: 'term', raw: tok.value, value: t.term };
      }

      // Hyphenated or multi-part word splits into implicit AND
      let node: QueryNode | null = null;
      for (const t of indexed) {
        if (!negated) {
          positiveTermsSet.add(t.term);
          rawPositiveTermsSet.add(t.raw);
        } else {
          excludedTermsSet.add(t.term);
        }
        const leaf: QueryNode = { type: 'term', raw: t.raw, value: t.term };
        node = node ? { type: 'and', left: node, right: leaf } : leaf;
      }
      return node;
    }

    // Unexpected stray token
    consume();
    return null;
  }

  let ast: QueryNode | null = parseOr();
  while (cursor < lexed.length) {
    const stray = parseOr();
    if (!stray) break;
    ast = ast ? { type: 'and', left: ast, right: stray } : stray;
  }

  return {
    raw,
    ast,
    positiveTerms: Array.from(positiveTermsSet),
    rawPositiveTerms: Array.from(rawPositiveTermsSet),
    phrases,
    excludedTerms: Array.from(excludedTermsSet),
    siteFilters,
    categoryFilters,
    titleTerms: Array.from(titleTermsSet),
    warnings,
  };
}
