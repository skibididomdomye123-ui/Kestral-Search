import type { TokenTrace } from './types';

export const STOPWORDS = new Set([
  'a', 'about', 'above', 'after', 'again', 'against', 'all', 'am', 'an', 'and',
  'any', 'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below',
  'between', 'both', 'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing',
  'down', 'during', 'each', 'few', 'for', 'from', 'further', 'had', 'has', 'have',
  'having', 'he', 'her', 'here', 'hers', 'herself', 'him', 'himself', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'itself', 'just', 'me', 'more',
  'most', 'my', 'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once',
  'only', 'or', 'other', 'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same',
  'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the', 'their', 'theirs',
  'them', 'themselves', 'then', 'there', 'these', 'they', 'this', 'those', 'through',
  'to', 'too', 'under', 'until', 'up', 'very', 'was', 'we', 'were', 'what', 'when',
  'where', 'which', 'while', 'who', 'whom', 'why', 'will', 'with', 'would', 'you',
  'your', 'yours', 'yourself', 'yourselves',
]);

// Authentic Porter Stemmer (Martin Porter, 1980)
const STEP2_LIST: Record<string, string> = {
  ational: 'ate',
  tional: 'tion',
  enci: 'ence',
  anci: 'ance',
  izer: 'ize',
  bli: 'ble',
  alli: 'al',
  entli: 'ent',
  eli: 'e',
  ousli: 'ous',
  ization: 'ize',
  ation: 'ate',
  ator: 'ate',
  alism: 'al',
  iveness: 'ive',
  fulness: 'ful',
  ousness: 'ous',
  aliti: 'al',
  iviti: 'ive',
  biliti: 'ble',
  logi: 'log',
};

const STEP3_LIST: Record<string, string> = {
  icate: 'ic',
  ative: '',
  alize: 'al',
  iciti: 'ic',
  ical: 'ic',
  ful: '',
  ness: '',
};

const C = '[^aeiou]';
const V = '[aeiouy]';
const CS = `${C}[^aeiouy]*`;
const VS = `${V}[aeiou]*`;

const MGR0 = new RegExp(`^(${CS})?${VS}${CS}`);
const MEQ1 = new RegExp(`^(${CS})?${VS}${CS}(${VS})?$`);
const MGR1 = new RegExp(`^(${CS})?${VS}${CS}${VS}${CS}`);
const S_V = new RegExp(`^(${CS})?${V}`);

const STEP1A_A = /^(.+?)(ss|i)es$/;
const STEP1A_B = /^(.+?)([^s])s$/;
const STEP1B_A = /^(.+?)eed$/;
const STEP1B_B = /^(.+?)(ed|ing)$/;
const STEP1B_FIX1 = /(at|bl|iz)$/;
const STEP1B_FIX2 = /([^aeiouylsz])\1$/;
const STEP1B_FIX3 = new RegExp(`^${CS}${V}[^aeiouwxy]$`);
const STEP1C = /^(.+?)y$/;
const STEP2 = /^(.+?)(ational|tional|enci|anci|izer|bli|alli|entli|eli|ousli|ization|ation|ator|alism|iveness|fulness|ousness|aliti|iviti|biliti|logi)$/;
const STEP3 = /^(.+?)(icate|ative|alize|iciti|ical|ful|ness)$/;
const STEP4_A = /^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/;
const STEP4_B = /^(.+?)(s|t)(ion)$/;
const STEP5_A = /^(.+?)e$/;
const STEP5_B = /ll$/;

export function porterStem(input: string): string {
  let w = input.toLowerCase();
  if (w.length < 3 || /\d/.test(w)) {
    return w;
  }

  let firstch = '';
  if (w[0] === 'y') {
    firstch = 'y';
    w = 'Y' + w.slice(1);
  }

  // Step 1a
  if (STEP1A_A.test(w)) {
    w = w.replace(STEP1A_A, '$1$2');
  } else if (STEP1A_B.test(w)) {
    w = w.replace(STEP1A_B, '$1$2');
  }

  // Step 1b
  let fp = STEP1B_A.exec(w);
  if (fp) {
    if (MGR0.test(fp[1])) {
      w = w.slice(0, -1);
    }
  } else {
    fp = STEP1B_B.exec(w);
    if (fp) {
      const stem = fp[1];
      if (S_V.test(stem)) {
        w = stem;
        if (STEP1B_FIX1.test(w)) {
          w += 'e';
        } else if (STEP1B_FIX2.test(w)) {
          w = w.slice(0, -1);
        } else if (STEP1B_FIX3.test(w)) {
          w += 'e';
        }
      }
    }
  }

  // Step 1c
  fp = STEP1C.exec(w);
  if (fp && S_V.test(fp[1])) {
    w = fp[1] + 'i';
  }

  // Step 2
  fp = STEP2.exec(w);
  if (fp && MGR0.test(fp[1])) {
    w = fp[1] + STEP2_LIST[fp[2]];
  }

  // Step 3
  fp = STEP3.exec(w);
  if (fp && MGR0.test(fp[1])) {
    w = fp[1] + STEP3_LIST[fp[2]];
  }

  // Step 4
  fp = STEP4_A.exec(w);
  if (fp) {
    if (MGR1.test(fp[1])) {
      w = fp[1];
    }
  } else {
    fp = STEP4_B.exec(w);
    if (fp && MGR1.test(fp[1] + fp[2])) {
      w = fp[1] + fp[2];
    }
  }

  // Step 5a
  fp = STEP5_A.exec(w);
  if (fp) {
    const stem = fp[1];
    if (MGR1.test(stem) || (MEQ1.test(stem) && !STEP1B_FIX3.test(stem))) {
      w = stem;
    }
  }

  // Step 5b
  if (STEP5_B.test(w) && MGR1.test(w)) {
    w = w.slice(0, -1);
  }

  if (firstch === 'y') {
    w = 'y' + w.slice(1);
  }

  return w;
}

const TOKEN_REGEX = /[a-zA-Z0-9]+(?:['’-][a-zA-Z0-9]+)*/g;

export interface TokenizeOptions {
  removeStopwords?: boolean;
  stem?: boolean;
}

export function traceTokens(text: string): TokenTrace[] {
  const traces: TokenTrace[] = [];
  let pos = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    // Strip possessive 's and punctuation inside hyphenated tokens cleanly
    const cleaned = raw.toLowerCase().replace(/['’]s$/i, '').replace(/['’-]/g, '');
    if (!cleaned || cleaned.length === 0) continue;

    const isStopword = STOPWORDS.has(cleaned);
    const stem = isStopword ? cleaned : porterStem(cleaned);
    traces.push({
      raw,
      normalized: cleaned,
      stem,
      position: pos,
      start,
      end,
      isStopword,
    });
    pos += 1;
  }

  return traces;
}

export interface IndexedToken {
  term: string;
  raw: string;
  position: number;
}

export function tokenizeForIndex(text: string, options: TokenizeOptions = {}): IndexedToken[] {
  const { removeStopwords = true, stem = true } = options;
  const traces = traceTokens(text);
  const tokens: IndexedToken[] = [];

  for (const t of traces) {
    if (removeStopwords && t.isStopword) {
      continue;
    }
    if (t.normalized.length < 2 && !/^[0-9]$/.test(t.normalized)) {
      continue;
    }
    tokens.push({
      term: stem ? t.stem : t.normalized,
      raw: t.normalized,
      position: t.position,
    });
  }

  return tokens;
}

export function extractUrlTokens(url: string): string[] {
  try {
    const parsed = new URL(url);
    const raw = `${parsed.hostname} ${parsed.pathname}`;
    return raw
      .split(/[^a-zA-Z0-9]+/)
      .map((part) => part.toLowerCase())
      .filter((part) => part.length >= 2 && !['http', 'https', 'www', 'com', 'org', 'net', 'io', 'edu', 'dev', 'html', 'htm', 'index'].includes(part))
      .map((part) => porterStem(part));
  } catch {
    return [];
  }
}

export function safeDomainFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return 'unknown';
  }
}

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = '';
    if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) {
      u.port = '';
    }
    let path = u.pathname;
    if (path.length > 1 && path.endsWith('/')) {
      path = path.slice(0, -1);
    }
    u.pathname = path;
    return u.toString();
  } catch {
    return raw.trim();
  }
}
