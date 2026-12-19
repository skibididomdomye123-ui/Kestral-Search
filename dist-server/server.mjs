// server.ts
import crypto2 from "node:crypto";
import dns from "node:dns/promises";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

// src/engine/tokenizer.ts
var STOPWORDS = /* @__PURE__ */ new Set([
  "a",
  "about",
  "above",
  "after",
  "again",
  "against",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "because",
  "been",
  "before",
  "being",
  "below",
  "between",
  "both",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "down",
  "during",
  "each",
  "few",
  "for",
  "from",
  "further",
  "had",
  "has",
  "have",
  "having",
  "he",
  "her",
  "here",
  "hers",
  "herself",
  "him",
  "himself",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "itself",
  "just",
  "me",
  "more",
  "most",
  "my",
  "myself",
  "no",
  "nor",
  "not",
  "now",
  "of",
  "off",
  "on",
  "once",
  "only",
  "or",
  "other",
  "our",
  "ours",
  "ourselves",
  "out",
  "over",
  "own",
  "same",
  "she",
  "should",
  "so",
  "some",
  "such",
  "than",
  "that",
  "the",
  "their",
  "theirs",
  "them",
  "themselves",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "too",
  "under",
  "until",
  "up",
  "very",
  "was",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "whom",
  "why",
  "will",
  "with",
  "would",
  "you",
  "your",
  "yours",
  "yourself",
  "yourselves"
]);
var STEP2_LIST = {
  ational: "ate",
  tional: "tion",
  enci: "ence",
  anci: "ance",
  izer: "ize",
  bli: "ble",
  alli: "al",
  entli: "ent",
  eli: "e",
  ousli: "ous",
  ization: "ize",
  ation: "ate",
  ator: "ate",
  alism: "al",
  iveness: "ive",
  fulness: "ful",
  ousness: "ous",
  aliti: "al",
  iviti: "ive",
  biliti: "ble",
  logi: "log"
};
var STEP3_LIST = {
  icate: "ic",
  ative: "",
  alize: "al",
  iciti: "ic",
  ical: "ic",
  ful: "",
  ness: ""
};
var C = "[^aeiou]";
var V = "[aeiouy]";
var CS = `${C}[^aeiouy]*`;
var VS = `${V}[aeiou]*`;
var MGR0 = new RegExp(`^(${CS})?${VS}${CS}`);
var MEQ1 = new RegExp(`^(${CS})?${VS}${CS}(${VS})?$`);
var MGR1 = new RegExp(`^(${CS})?${VS}${CS}${VS}${CS}`);
var S_V = new RegExp(`^(${CS})?${V}`);
var STEP1A_A = /^(.+?)(ss|i)es$/;
var STEP1A_B = /^(.+?)([^s])s$/;
var STEP1B_A = /^(.+?)eed$/;
var STEP1B_B = /^(.+?)(ed|ing)$/;
var STEP1B_FIX1 = /(at|bl|iz)$/;
var STEP1B_FIX2 = /([^aeiouylsz])\1$/;
var STEP1B_FIX3 = new RegExp(`^${CS}${V}[^aeiouwxy]$`);
var STEP1C = /^(.+?)y$/;
var STEP2 = /^(.+?)(ational|tional|enci|anci|izer|bli|alli|entli|eli|ousli|ization|ation|ator|alism|iveness|fulness|ousness|aliti|iviti|biliti|logi)$/;
var STEP3 = /^(.+?)(icate|ative|alize|iciti|ical|ful|ness)$/;
var STEP4_A = /^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/;
var STEP4_B = /^(.+?)(s|t)(ion)$/;
var STEP5_A = /^(.+?)e$/;
var STEP5_B = /ll$/;
function porterStem(input) {
  let w = input.toLowerCase();
  if (w.length < 3 || /\d/.test(w)) {
    return w;
  }
  let firstch = "";
  if (w[0] === "y") {
    firstch = "y";
    w = "Y" + w.slice(1);
  }
  if (STEP1A_A.test(w)) {
    w = w.replace(STEP1A_A, "$1$2");
  } else if (STEP1A_B.test(w)) {
    w = w.replace(STEP1A_B, "$1$2");
  }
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
          w += "e";
        } else if (STEP1B_FIX2.test(w)) {
          w = w.slice(0, -1);
        } else if (STEP1B_FIX3.test(w)) {
          w += "e";
        }
      }
    }
  }
  fp = STEP1C.exec(w);
  if (fp && S_V.test(fp[1])) {
    w = fp[1] + "i";
  }
  fp = STEP2.exec(w);
  if (fp && MGR0.test(fp[1])) {
    w = fp[1] + STEP2_LIST[fp[2]];
  }
  fp = STEP3.exec(w);
  if (fp && MGR0.test(fp[1])) {
    w = fp[1] + STEP3_LIST[fp[2]];
  }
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
  fp = STEP5_A.exec(w);
  if (fp) {
    const stem = fp[1];
    if (MGR1.test(stem) || MEQ1.test(stem) && !STEP1B_FIX3.test(stem)) {
      w = stem;
    }
  }
  if (STEP5_B.test(w) && MGR1.test(w)) {
    w = w.slice(0, -1);
  }
  if (firstch === "y") {
    w = "y" + w.slice(1);
  }
  return w;
}
var TOKEN_REGEX = /[a-zA-Z0-9]+(?:['’-][a-zA-Z0-9]+)*/g;
function traceTokens(text) {
  const traces = [];
  let pos = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match;
  while ((match = TOKEN_REGEX.exec(text)) !== null) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    const cleaned = raw.toLowerCase().replace(/['’]s$/i, "").replace(/['’-]/g, "");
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
      isStopword
    });
    pos += 1;
  }
  return traces;
}
function tokenizeForIndex(text, options = {}) {
  const { removeStopwords = true, stem = true } = options;
  const traces = traceTokens(text);
  const tokens = [];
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
      position: t.position
    });
  }
  return tokens;
}
function extractUrlTokens(url) {
  try {
    const parsed = new URL(url);
    const raw = `${parsed.hostname} ${parsed.pathname}`;
    return raw.split(/[^a-zA-Z0-9]+/).map((part) => part.toLowerCase()).filter((part) => part.length >= 2 && !["http", "https", "www", "com", "org", "net", "io", "edu", "dev", "html", "htm", "index"].includes(part)).map((part) => porterStem(part));
  } catch {
    return [];
  }
}
function safeDomainFromUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "unknown";
  }
}
function normalizeUrl(raw) {
  try {
    const u = new URL(raw);
    u.hash = "";
    if (u.protocol === "http:" && u.port === "80" || u.protocol === "https:" && u.port === "443") {
      u.port = "";
    }
    let path2 = u.pathname;
    if (path2.length > 1 && path2.endsWith("/")) {
      path2 = path2.slice(0, -1);
    }
    u.pathname = path2;
    return u.toString();
  } catch {
    return raw.trim();
  }
}

// src/engine/crawler.ts
var ENTITY_MAP = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "\u2013",
  mdash: "\u2014",
  hellip: "\u2026",
  copy: "\xA9",
  rsquo: "\u2019",
  lsquo: "\u2018",
  rdquo: "\u201D",
  ldquo: "\u201C"
};
function decodeHtmlEntities(input) {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (_match, entity) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 1114111 ? String.fromCodePoint(code) : " ";
    }
    if (entity.startsWith("#")) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 1114111 ? String.fromCodePoint(code) : " ";
    }
    return ENTITY_MAP[entity.toLowerCase()] ?? " ";
  });
}
function collapseWhitespace(input) {
  return input.replace(/\s+/g, " ").trim();
}
function stripTagsToText(html) {
  return collapseWhitespace(decodeHtmlEntities(html.replace(/<[^>]+>/g, " ")));
}
function parseHtmlDocument(html, baseUrl) {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, " ");
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(withoutComments);
  const title = titleMatch ? stripTagsToText(titleMatch[1]).slice(0, 180) : safeDomainFromUrl(baseUrl);
  let summary = "";
  const metaRegex = /<meta\s+[^>]*>/gi;
  let metaMatch;
  while ((metaMatch = metaRegex.exec(withoutComments)) !== null) {
    const tag = metaMatch[0];
    if (/name\s*=\s*["']description["']/i.test(tag) || /property\s*=\s*["']og:description["']/i.test(tag)) {
      const contentMatch = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (contentMatch) {
        summary = collapseWhitespace(decodeHtmlEntities(contentMatch[1] ?? contentMatch[2] ?? "")).slice(0, 320);
        if (summary) break;
      }
    }
  }
  const linksSet = /* @__PURE__ */ new Set();
  const linkRegex = /<a\s+[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let linkMatch;
  while ((linkMatch = linkRegex.exec(withoutComments)) !== null) {
    const rawHref = (linkMatch[1] ?? linkMatch[2] ?? linkMatch[3] ?? "").trim();
    if (!rawHref || rawHref.startsWith("#") || /^(mailto|javascript|tel|data):/i.test(rawHref)) {
      continue;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
      if (/\.(pdf|png|jpe?g|gif|webp|svg|ico|zip|gz|tar|mp4|mp3|css|js|json|xml)$/i.test(resolved.pathname)) {
        continue;
      }
      linksSet.add(normalizeUrl(resolved.toString()));
      if (linksSet.size >= 40) break;
    } catch {
      continue;
    }
  }
  let cleaned = withoutComments.replace(/<(script|style|noscript|svg|iframe|head|template|canvas|object)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const headings = [];
  const headingRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hMatch;
  while ((hMatch = headingRegex.exec(cleaned)) !== null) {
    const text = stripTagsToText(hMatch[1]);
    if (text && text.length >= 2 && text.length <= 160 && !headings.includes(text)) {
      headings.push(text);
    }
    if (headings.length >= 16) break;
  }
  const mainMatch = /<(main|article)[^>]*>([\s\S]*?)<\/\1>/i.exec(cleaned);
  let bodySource = cleaned;
  if (mainMatch) {
    const candidateText = stripTagsToText(mainMatch[2]);
    if (candidateText.length >= 180) {
      bodySource = mainMatch[2];
    }
  } else {
    bodySource = cleaned.replace(/<(nav|footer|aside|header)[^>]*>[\s\S]*?<\/\1>/gi, " ");
  }
  const body = stripTagsToText(bodySource).slice(0, 24e3);
  const finalSummary = summary || body.slice(0, 220);
  return {
    title: title || safeDomainFromUrl(baseUrl),
    summary: finalSummary,
    headings,
    body: body || finalSummary,
    links: Array.from(linksSet)
  };
}
function isPrivateOrBlockedIp(ip) {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed) return true;
  if (trimmed.startsWith("::ffff:")) {
    return isPrivateOrBlockedIp(trimmed.slice(7));
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
    if (a === 0) return true;
    if (a === 10) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0 && c === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (trimmed.includes(":")) {
    if (trimmed === "::" || trimmed === "::1") return true;
    if (trimmed.startsWith("fc") || trimmed.startsWith("fd")) return true;
    if (trimmed.startsWith("fe8") || trimmed.startsWith("fe9") || trimmed.startsWith("fea") || trimmed.startsWith("feb")) {
      return true;
    }
    if (trimmed.startsWith("ff")) return true;
    return false;
  }
  return true;
}
function validateCrawlUrlFormat(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: "Please enter a valid URL starting with https:// or http://." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, reason: "Only http:// and https:// URLs are allowed." };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, reason: "URLs containing embedded credentials are not allowed." };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return { valid: false, reason: "Local and internal network hostnames cannot be crawled." };
  }
  const bareHost = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (/^[\d.]+$/.test(bareHost) || bareHost.includes(":")) {
    if (isPrivateOrBlockedIp(bareHost)) {
      return { valid: false, reason: "Private, loopback, or metadata IP addresses cannot be crawled." };
    }
  }
  return { valid: true, url: parsed };
}

// src/engine/pagerank.ts
function computePageRank(documents, options = {}) {
  const dampingFactor = Math.min(0.99, Math.max(0.1, options.dampingFactor ?? 0.85));
  const maxIterations = options.maxIterations ?? 60;
  const tolerance = options.tolerance ?? 1e-6;
  const n = documents.length;
  const scores = /* @__PURE__ */ new Map();
  const inlinks = /* @__PURE__ */ new Map();
  const outlinks = /* @__PURE__ */ new Map();
  const iterations = [];
  if (n === 0) {
    return { scores, iterations, converged: true, dampingFactor, inlinks, outlinks };
  }
  const urlToDocId = /* @__PURE__ */ new Map();
  for (const doc of documents) {
    urlToDocId.set(normalizeUrl(doc.url), doc.id);
    inlinks.set(doc.id, []);
    outlinks.set(doc.id, []);
    scores.set(doc.id, 1 / n);
  }
  for (const doc of documents) {
    const targets = /* @__PURE__ */ new Set();
    for (const rawLink of doc.outlinks) {
      const targetId = urlToDocId.get(normalizeUrl(rawLink));
      if (targetId && targetId !== doc.id) {
        targets.add(targetId);
      }
    }
    const targetList = Array.from(targets);
    outlinks.set(doc.id, targetList);
    for (const targetId of targetList) {
      inlinks.get(targetId).push(doc.id);
    }
  }
  let converged = false;
  const baseRank = (1 - dampingFactor) / n;
  for (let iter = 1; iter <= maxIterations; iter++) {
    let danglingMass = 0;
    for (const doc of documents) {
      const outs = outlinks.get(doc.id);
      if (outs.length === 0) {
        danglingMass += scores.get(doc.id);
      }
    }
    const danglingShare = dampingFactor * danglingMass / n;
    const nextScores = /* @__PURE__ */ new Map();
    let delta = 0;
    for (const doc of documents) {
      let incomingSum = 0;
      const ins = inlinks.get(doc.id);
      for (const srcId of ins) {
        const srcOutCount = outlinks.get(srcId).length;
        if (srcOutCount > 0) {
          incomingSum += scores.get(srcId) / srcOutCount;
        }
      }
      const nextScore = baseRank + danglingShare + dampingFactor * incomingSum;
      nextScores.set(doc.id, nextScore);
      delta += Math.abs(nextScore - scores.get(doc.id));
    }
    for (const [docId, value] of nextScores.entries()) {
      scores.set(docId, value);
    }
    iterations.push({ iteration: iter, delta });
    if (delta < tolerance) {
      converged = true;
      break;
    }
  }
  return { scores, iterations, converged, dampingFactor, inlinks, outlinks };
}

// src/engine/queryParser.ts
function lexQuery(input) {
  const tokens = [];
  let i = 0;
  const len = input.length;
  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === "(") {
      tokens.push({ kind: "LPAREN", value: "(" });
      i += 1;
      continue;
    }
    if (ch === ")") {
      tokens.push({ kind: "RPAREN", value: ")" });
      i += 1;
      continue;
    }
    if (ch === '"') {
      let j2 = i + 1;
      let buf = "";
      while (j2 < len && input[j2] !== '"') {
        buf += input[j2];
        j2 += 1;
      }
      i = j2 < len ? j2 + 1 : j2;
      if (buf.trim()) {
        tokens.push({ kind: "PHRASE", value: buf.trim() });
      }
      continue;
    }
    if (ch === "-" && i + 1 < len && !/\s/.test(input[i + 1])) {
      tokens.push({ kind: "MINUS", value: "-" });
      i += 1;
      continue;
    }
    let j = i;
    while (j < len && !/[\s()"]/.test(input[j])) {
      j += 1;
    }
    const word = input.slice(i, j);
    i = j;
    if (word === "AND" || word === "&&") {
      tokens.push({ kind: "AND", value: "AND" });
      continue;
    }
    if (word === "OR" || word === "||") {
      tokens.push({ kind: "OR", value: "OR" });
      continue;
    }
    if (word === "NOT") {
      tokens.push({ kind: "NOT", value: "NOT" });
      continue;
    }
    const fieldMatch = /^(site|title|category|body):(.+)$/i.exec(word);
    if (fieldMatch) {
      tokens.push({
        kind: "FIELD",
        key: fieldMatch[1].toLowerCase(),
        value: fieldMatch[2]
      });
      continue;
    }
    tokens.push({ kind: "WORD", value: word });
  }
  return tokens;
}
function buildStemmedTerm(raw) {
  const cleaned = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleaned) return "";
  return porterStem(cleaned);
}
function parseQuery(rawInput) {
  const raw = rawInput.trim().slice(0, 300);
  const warnings = [];
  const lexed = lexQuery(raw);
  const positiveTermsSet = /* @__PURE__ */ new Set();
  const rawPositiveTermsSet = /* @__PURE__ */ new Set();
  const phrases = [];
  const excludedTermsSet = /* @__PURE__ */ new Set();
  const siteFilters = [];
  const categoryFilters = [];
  const titleTermsSet = /* @__PURE__ */ new Set();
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
      warnings: []
    };
  }
  let cursor = 0;
  const peek = () => lexed[cursor];
  const consume = () => lexed[cursor++];
  function parseOr() {
    let left = parseAnd();
    while (peek() && peek().kind === "OR") {
      consume();
      const right = parseAnd();
      if (left && right) {
        left = { type: "or", left, right };
      } else if (right) {
        left = right;
      }
    }
    return left;
  }
  function parseAnd() {
    let left = parseUnary();
    while (peek()) {
      const next = peek();
      if (next.kind === "RPAREN" || next.kind === "OR") {
        break;
      }
      if (next.kind === "AND") {
        consume();
      }
      const right = parseUnary();
      if (left && right) {
        left = { type: "and", left, right };
      } else if (right) {
        left = right;
      } else {
        break;
      }
    }
    return left;
  }
  function parseUnary(negated = false) {
    const tok = peek();
    if (!tok) return null;
    if (tok.kind === "NOT" || tok.kind === "MINUS") {
      consume();
      const operand = parseUnary(true);
      if (!operand) {
        warnings.push("Trailing exclusion operator ignored.");
        return null;
      }
      return { type: "not", operand };
    }
    if (tok.kind === "LPAREN") {
      consume();
      const expr = parseOr();
      if (peek() && peek().kind === "RPAREN") {
        consume();
      } else {
        warnings.push("Unclosed parenthesis automatically closed.");
      }
      return expr;
    }
    if (tok.kind === "PHRASE") {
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
      return { type: "phrase", raw: tok.value, terms };
    }
    if (tok.kind === "FIELD") {
      consume();
      const key = tok.key;
      const value = tok.value.trim();
      if (key === "site") {
        const cleanedSite = value.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
        if (!negated) siteFilters.push(cleanedSite);
        return { type: "filter", key: "site", value: cleanedSite };
      }
      if (key === "category") {
        const cat = value.toLowerCase();
        if (!negated) categoryFilters.push(cat);
        return { type: "filter", key: "category", value: cat };
      }
      if (key === "title" || key === "body") {
        const stemmed = buildStemmedTerm(value);
        if (!stemmed) return null;
        if (!negated) {
          positiveTermsSet.add(stemmed);
          rawPositiveTermsSet.add(value.toLowerCase());
          if (key === "title") titleTermsSet.add(stemmed);
        } else {
          excludedTermsSet.add(stemmed);
        }
        return { type: "term", raw: value, value: stemmed, field: key };
      }
      return null;
    }
    if (tok.kind === "WORD") {
      consume();
      const indexed = tokenizeForIndex(tok.value, { removeStopwords: true, stem: true });
      if (indexed.length === 0) {
        const fallback = buildStemmedTerm(tok.value);
        if (!fallback) return null;
        if (!negated) {
          positiveTermsSet.add(fallback);
          rawPositiveTermsSet.add(tok.value.toLowerCase());
        } else {
          excludedTermsSet.add(fallback);
        }
        return { type: "term", raw: tok.value, value: fallback };
      }
      if (indexed.length === 1) {
        const t = indexed[0];
        if (!negated) {
          positiveTermsSet.add(t.term);
          rawPositiveTermsSet.add(t.raw);
        } else {
          excludedTermsSet.add(t.term);
        }
        return { type: "term", raw: tok.value, value: t.term };
      }
      let node = null;
      for (const t of indexed) {
        if (!negated) {
          positiveTermsSet.add(t.term);
          rawPositiveTermsSet.add(t.raw);
        } else {
          excludedTermsSet.add(t.term);
        }
        const leaf = { type: "term", raw: t.raw, value: t.term };
        node = node ? { type: "and", left: node, right: leaf } : leaf;
      }
      return node;
    }
    consume();
    return null;
  }
  let ast = parseOr();
  while (cursor < lexed.length) {
    const stray = parseOr();
    if (!stray) break;
    ast = ast ? { type: "and", left: ast, right: stray } : stray;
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
    warnings
  };
}

// src/engine/snippet.ts
function buildSnippet(body, summary, queryStems, maxLength = 210) {
  const source = body.trim() || summary.trim();
  if (!source) {
    return [{ text: "", highlighted: false }];
  }
  const stemSet = new Set(queryStems.filter(Boolean));
  if (stemSet.size === 0) {
    const truncated = source.length > maxLength ? source.slice(0, maxLength).replace(/\s+\S*$/, "") + "\u2026" : source;
    return [{ text: truncated, highlighted: false }];
  }
  const tokens = traceTokens(source);
  const matchingIndices = [];
  for (const t of tokens) {
    if (!t.isStopword && stemSet.has(t.stem)) {
      matchingIndices.push({ start: t.start, end: t.end, stem: t.stem });
    } else if (stemSet.has(t.normalized)) {
      matchingIndices.push({ start: t.start, end: t.end, stem: t.normalized });
    }
  }
  let windowStart = 0;
  let windowEnd = Math.min(source.length, maxLength);
  if (matchingIndices.length > 0) {
    let bestScore = -1;
    let bestAnchor = matchingIndices[0].start;
    for (const anchor of matchingIndices) {
      const candidateStart = Math.max(0, anchor.start - 55);
      const candidateEnd = Math.min(source.length, candidateStart + maxLength);
      const uniqueHits = /* @__PURE__ */ new Set();
      let totalHits = 0;
      for (const hit of matchingIndices) {
        if (hit.start >= candidateStart && hit.end <= candidateEnd) {
          uniqueHits.add(hit.stem);
          totalHits += 1;
        }
      }
      const score = uniqueHits.size * 10 + totalHits;
      if (score > bestScore) {
        bestScore = score;
        bestAnchor = candidateStart;
      }
    }
    windowStart = bestAnchor;
    if (windowStart > 0) {
      const nextSpace = source.indexOf(" ", windowStart);
      if (nextSpace !== -1 && nextSpace < windowStart + 25) {
        windowStart = nextSpace + 1;
      }
    }
    windowEnd = Math.min(source.length, windowStart + maxLength);
    if (windowEnd < source.length) {
      const lastSpace = source.lastIndexOf(" ", windowEnd);
      if (lastSpace > windowStart + maxLength * 0.6) {
        windowEnd = lastSpace;
      }
    }
  }
  const excerpt = source.slice(windowStart, windowEnd).trim();
  const prefix = windowStart > 0 ? "\u2026" : "";
  const suffix = windowEnd < source.length ? "\u2026" : "";
  const excerptTokens = traceTokens(excerpt);
  const segments = [];
  let cursor = 0;
  if (prefix) {
    segments.push({ text: prefix, highlighted: false });
  }
  for (const t of excerptTokens) {
    const isHit = !t.isStopword && stemSet.has(t.stem) || stemSet.has(t.normalized);
    if (!isHit) continue;
    if (t.start < cursor) continue;
    if (t.start > cursor) {
      segments.push({ text: excerpt.slice(cursor, t.start), highlighted: false });
    }
    segments.push({ text: excerpt.slice(t.start, t.end), highlighted: true });
    cursor = t.end;
  }
  if (cursor < excerpt.length) {
    segments.push({ text: excerpt.slice(cursor), highlighted: false });
  }
  if (suffix) {
    segments.push({ text: suffix, highlighted: false });
  }
  return segments.length > 0 ? segments : [{ text: excerpt, highlighted: false }];
}

// src/engine/trie.ts
var PrefixTrie = class {
  constructor() {
    this.root = { children: /* @__PURE__ */ new Map(), isEnd: false, frequency: 0 };
  }
  insert(word, weight = 1) {
    const normalized = word.toLowerCase().trim();
    if (normalized.length < 2) return;
    let node = this.root;
    for (const ch of normalized) {
      let next = node.children.get(ch);
      if (!next) {
        next = { children: /* @__PURE__ */ new Map(), isEnd: false, frequency: 0 };
        node.children.set(ch, next);
      }
      node = next;
    }
    node.isEnd = true;
    node.frequency += weight;
  }
  suggest(prefix, limit = 6) {
    const normalized = prefix.toLowerCase().trim();
    if (!normalized) return [];
    let node = this.root;
    for (const ch of normalized) {
      node = node.children.get(ch);
      if (!node) return [];
    }
    const matches = [];
    const stack = [{ node, word: normalized }];
    while (stack.length > 0) {
      const current = stack.pop();
      if (current.node.isEnd && current.word !== normalized) {
        matches.push({ word: current.word, frequency: current.node.frequency });
      }
      for (const [ch, child] of current.node.children.entries()) {
        if (current.word.length < 36) {
          stack.push({ node: child, word: current.word + ch });
        }
      }
    }
    matches.sort((a, b) => b.frequency - a.frequency || a.word.localeCompare(b.word));
    return matches.slice(0, limit).map((m) => m.word);
  }
};
function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}
function findSpellingCorrection(rawWord, vocabulary) {
  const word = rawWord.toLowerCase().trim();
  if (word.length < 3 || /\d/.test(word)) return null;
  if (vocabulary.has(word)) return null;
  const maxDist = word.length <= 4 ? 1 : 2;
  let bestCandidate = null;
  let bestDist = maxDist + 1;
  let bestFreq = -1;
  for (const [candidate, freq] of vocabulary.entries()) {
    if (Math.abs(candidate.length - word.length) > maxDist) continue;
    const dist = editDistance(word, candidate);
    if (dist === 0) return null;
    if (dist < bestDist || dist === bestDist && freq > bestFreq) {
      bestDist = dist;
      bestFreq = freq;
      bestCandidate = candidate;
    }
  }
  return bestCandidate;
}

// src/engine/types.ts
var DEFAULT_RANK_CONFIG = {
  k1: 1.5,
  b: 0.75,
  titleBoost: 2.8,
  headingBoost: 1.6,
  urlBoost: 1.3,
  phraseBoost: 2.2,
  pageRankWeight: 18,
  dampingFactor: 0.85
};

// src/engine/searchEngine.ts
function emptyFieldCounts() {
  return { title: 0, headings: 0, body: 0, url: 0 };
}
var SearchEngine = class {
  constructor(initialDocs = [], config = {}) {
    this.docs = /* @__PURE__ */ new Map();
    this.forward = /* @__PURE__ */ new Map();
    this.inverted = /* @__PURE__ */ new Map();
    this.rawVocab = /* @__PURE__ */ new Map();
    this.trie = new PrefixTrie();
    this.pageRank = {
      scores: /* @__PURE__ */ new Map(),
      iterations: [],
      converged: true,
      dampingFactor: DEFAULT_RANK_CONFIG.dampingFactor,
      inlinks: /* @__PURE__ */ new Map(),
      outlinks: /* @__PURE__ */ new Map()
    };
    this.config = { ...DEFAULT_RANK_CONFIG };
    this.avgDocLength = 1;
    this.totalWords = 0;
    this.totalPostings = 0;
    this.totalLinks = 0;
    this.lastIndexedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.config = { ...DEFAULT_RANK_CONFIG, ...config };
    this.replaceCorpus(initialDocs);
  }
  getConfig() {
    return { ...this.config };
  }
  updateConfig(partial) {
    const next = { ...this.config };
    if (typeof partial.k1 === "number" && Number.isFinite(partial.k1)) {
      next.k1 = Math.min(3.5, Math.max(0.1, partial.k1));
    }
    if (typeof partial.b === "number" && Number.isFinite(partial.b)) {
      next.b = Math.min(1, Math.max(0, partial.b));
    }
    if (typeof partial.titleBoost === "number" && Number.isFinite(partial.titleBoost)) {
      next.titleBoost = Math.min(8, Math.max(0, partial.titleBoost));
    }
    if (typeof partial.headingBoost === "number" && Number.isFinite(partial.headingBoost)) {
      next.headingBoost = Math.min(6, Math.max(0, partial.headingBoost));
    }
    if (typeof partial.urlBoost === "number" && Number.isFinite(partial.urlBoost)) {
      next.urlBoost = Math.min(5, Math.max(0, partial.urlBoost));
    }
    if (typeof partial.phraseBoost === "number" && Number.isFinite(partial.phraseBoost)) {
      next.phraseBoost = Math.min(8, Math.max(0, partial.phraseBoost));
    }
    if (typeof partial.pageRankWeight === "number" && Number.isFinite(partial.pageRankWeight)) {
      next.pageRankWeight = Math.min(80, Math.max(0, partial.pageRankWeight));
    }
    const dampingChanged = typeof partial.dampingFactor === "number" && Number.isFinite(partial.dampingFactor) && Math.abs(Math.min(0.99, Math.max(0.1, partial.dampingFactor)) - this.config.dampingFactor) > 1e-4;
    if (typeof partial.dampingFactor === "number" && Number.isFinite(partial.dampingFactor)) {
      next.dampingFactor = Math.min(0.99, Math.max(0.1, partial.dampingFactor));
    }
    this.config = next;
    if (dampingChanged) {
      this.recomputePageRank();
    }
    return this.getConfig();
  }
  replaceCorpus(documents) {
    this.docs.clear();
    for (const doc of documents) {
      const normalized = normalizeUrl(doc.url);
      this.docs.set(doc.id, {
        ...doc,
        url: normalized,
        domain: doc.domain || safeDomainFromUrl(normalized)
      });
    }
    this.rebuildIndex();
  }
  upsertDocument(doc) {
    const normalizedUrl = normalizeUrl(doc.url);
    let existingId = null;
    for (const [id, existing] of this.docs.entries()) {
      if (id === doc.id || normalizeUrl(existing.url) === normalizedUrl) {
        existingId = id;
        break;
      }
    }
    const finalDoc = {
      ...doc,
      id: existingId ?? doc.id,
      url: normalizedUrl,
      domain: safeDomainFromUrl(normalizedUrl),
      indexedAt: doc.indexedAt || (/* @__PURE__ */ new Date()).toISOString()
    };
    this.docs.set(finalDoc.id, finalDoc);
    this.rebuildIndex();
    return { status: existingId ? "updated" : "indexed", doc: finalDoc };
  }
  deleteDocument(id) {
    if (!this.docs.has(id)) return false;
    this.docs.delete(id);
    this.rebuildIndex();
    return true;
  }
  getAllDocuments() {
    return Array.from(this.docs.values());
  }
  recomputePageRank() {
    const docsList = Array.from(this.docs.values());
    this.pageRank = computePageRank(docsList, {
      dampingFactor: this.config.dampingFactor,
      maxIterations: 60,
      tolerance: 1e-6
    });
    let links = 0;
    for (const outs of this.pageRank.outlinks.values()) {
      links += outs.length;
    }
    this.totalLinks = links;
  }
  rebuildIndex() {
    this.forward.clear();
    this.inverted.clear();
    this.rawVocab.clear();
    this.trie = new PrefixTrie();
    this.totalWords = 0;
    this.totalPostings = 0;
    let totalBodyLength = 0;
    for (const doc of this.docs.values()) {
      const titleTokens = tokenizeForIndex(doc.title, { removeStopwords: true, stem: true });
      const headingTokens = tokenizeForIndex(doc.headings.join(" "), { removeStopwords: true, stem: true });
      const bodyTokens = tokenizeForIndex(doc.body, { removeStopwords: true, stem: true });
      const urlStems = extractUrlTokens(doc.url);
      const phrasePositions = /* @__PURE__ */ new Map();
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
      const titlePhrasePositions = /* @__PURE__ */ new Map();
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
      for (let i = 0; i + 1 < titleTraces.length; i++) {
        if (!titleTraces[i].isStopword && titleTraces[i].normalized.length >= 2) {
          this.trie.insert(`${titleTraces[i].normalized} ${titleTraces[i + 1].normalized}`, 3);
        }
      }
      const termFreqs = /* @__PURE__ */ new Map();
      const ensurePosting = (term, rawForm) => {
        let bucket = this.inverted.get(term);
        if (!bucket) {
          bucket = { postings: /* @__PURE__ */ new Map(), sampleForms: /* @__PURE__ */ new Map(), totalTf: 0 };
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
            fieldCounts: emptyFieldCounts()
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
        this.inverted.get(tok.term).totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }
      for (const tok of headingTokens) {
        const p = ensurePosting(tok.term, tok.raw);
        p.fieldCounts.headings += 1;
        p.tf += 1;
        this.inverted.get(tok.term).totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }
      for (const tok of bodyTokens) {
        const p = ensurePosting(tok.term, tok.raw);
        p.fieldCounts.body += 1;
        p.positions.push(tok.position);
        p.tf += 1;
        this.inverted.get(tok.term).totalTf += 1;
        termFreqs.set(tok.term, (termFreqs.get(tok.term) ?? 0) + 1);
      }
      for (const urlStem of urlStems) {
        const p = ensurePosting(urlStem);
        p.fieldCounts.url += 1;
        this.inverted.get(urlStem).totalTf += 1;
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
        titlePhrasePositions
      });
    }
    this.avgDocLength = this.docs.size > 0 ? totalBodyLength / this.docs.size : 1;
    this.lastIndexedAt = (/* @__PURE__ */ new Date()).toISOString();
    this.recomputePageRank();
  }
  matchesPhrase(docId, phraseTerms, field) {
    if (phraseTerms.length === 0) return false;
    const record = this.forward.get(docId);
    if (!record) return false;
    const maps = field === "title" ? [record.titlePhrasePositions] : field === "body" ? [record.phrasePositions] : [record.titlePhrasePositions, record.phrasePositions];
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
  evalNode(node, universe) {
    switch (node.type) {
      case "term": {
        const bucket = this.inverted.get(node.value);
        if (!bucket) return /* @__PURE__ */ new Set();
        const matches = /* @__PURE__ */ new Set();
        for (const [docId, posting] of bucket.postings.entries()) {
          if (node.field === "title" && posting.fieldCounts.title === 0) continue;
          if (node.field === "body" && posting.fieldCounts.body === 0) continue;
          matches.add(docId);
        }
        return matches;
      }
      case "phrase": {
        const matches = /* @__PURE__ */ new Set();
        for (const docId of universe) {
          if (this.matchesPhrase(docId, node.terms, node.field)) {
            matches.add(docId);
          }
        }
        return matches;
      }
      case "filter": {
        const matches = /* @__PURE__ */ new Set();
        for (const docId of universe) {
          const doc = this.docs.get(docId);
          if (!doc) continue;
          if (node.key === "site") {
            if (doc.domain === node.value || doc.domain.endsWith("." + node.value) || doc.domain.includes(node.value)) {
              matches.add(docId);
            }
          } else if (node.key === "category") {
            if (doc.category.toLowerCase().includes(node.value)) {
              matches.add(docId);
            }
          }
        }
        return matches;
      }
      case "not": {
        const excluded = this.evalNode(node.operand, universe);
        const result = /* @__PURE__ */ new Set();
        for (const id of universe) {
          if (!excluded.has(id)) result.add(id);
        }
        return result;
      }
      case "and": {
        const left = this.evalNode(node.left, universe);
        const right = this.evalNode(node.right, universe);
        const result = /* @__PURE__ */ new Set();
        for (const id of left) {
          if (right.has(id)) result.add(id);
        }
        return result;
      }
      case "or": {
        const left = this.evalNode(node.left, universe);
        const right = this.evalNode(node.right, universe);
        const result = new Set(left);
        for (const id of right) result.add(id);
        return result;
      }
    }
  }
  computeIdf(df, totalDocs) {
    if (totalDocs === 0) return 0;
    return Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
  }
  search(rawQuery, options = {}) {
    const startMs = performance.now();
    const parsed = parseQuery(rawQuery);
    const activeConfig = options.configOverride ? { ...this.config, ...options.configOverride } : this.config;
    const sort = options.sort ?? "relevance";
    const activeCategory = options.category && options.category !== "All" ? options.category : null;
    const limit = Math.min(100, Math.max(1, options.limit ?? 50));
    const universe = new Set(this.docs.keys());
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
        rankConfig: activeConfig
      };
    }
    const matchingIds = this.evalNode(parsed.ast, universe);
    const totalDocs = this.docs.size;
    const matchedCatCounts = /* @__PURE__ */ new Map();
    for (const docId of matchingIds) {
      const doc = this.docs.get(docId);
      matchedCatCounts.set(doc.category, (matchedCatCounts.get(doc.category) ?? 0) + 1);
    }
    const rawResults = [];
    const { k1, b, titleBoost, headingBoost, urlBoost, phraseBoost, pageRankWeight } = activeConfig;
    for (const docId of matchingIds) {
      const doc = this.docs.get(docId);
      if (activeCategory && doc.category.toLowerCase() !== activeCategory.toLowerCase()) {
        continue;
      }
      const record = this.forward.get(docId);
      const docLength = record.bodyTokensLength;
      const lengthNorm = 1 - b + b * (docLength / this.avgDocLength);
      let bm25Total = 0;
      const termDetails = [];
      for (let i = 0; i < parsed.positiveTerms.length; i++) {
        const term = parsed.positiveTerms[i];
        const rawTerm = parsed.rawPositiveTerms[i] ?? term;
        const bucket = this.inverted.get(term);
        if (!bucket) continue;
        const posting = bucket.postings.get(docId);
        if (!posting) continue;
        const df = bucket.postings.size;
        const idf = this.computeIdf(df, totalDocs);
        const weightedTf = posting.fieldCounts.body + posting.fieldCounts.title * titleBoost + posting.fieldCounts.headings * headingBoost + posting.fieldCounts.url * urlBoost;
        const bm25Term = weightedTf > 0 ? idf * (weightedTf * (k1 + 1) / (weightedTf + k1 * lengthNorm)) : 0;
        bm25Total += bm25Term;
        termDetails.push({
          term,
          rawTerm,
          tf: posting.tf,
          weightedTf: Number(weightedTf.toFixed(2)),
          df,
          idf: Number(idf.toFixed(4)),
          bm25: Number(bm25Term.toFixed(4)),
          fieldHits: { ...posting.fieldCounts }
        });
      }
      let phraseBonus = 0;
      const matchedPhrases = [];
      for (const phrase of parsed.phrases) {
        if (this.matchesPhrase(docId, phrase)) {
          phraseBonus += phraseBoost;
          matchedPhrases.push(phrase.join(" "));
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
          matchedPhrases
        }
      });
    }
    rawResults.sort((a, bItem) => {
      if (sort === "pagerank") {
        return bItem.pageRank - a.pageRank || bItem.score.totalScore - a.score.totalScore;
      }
      if (sort === "bm25") {
        return bItem.score.bm25Total - a.score.bm25Total || bItem.pageRank - a.pageRank;
      }
      if (sort === "newest") {
        return new Date(bItem.indexedAt).getTime() - new Date(a.indexedAt).getTime();
      }
      return bItem.score.totalScore - a.score.totalScore || bItem.pageRank - a.pageRank;
    });
    let didYouMean = null;
    if (parsed.raw && !parsed.raw.includes('"')) {
      const tokens = parsed.raw.split(/\s+/);
      let corrected = false;
      const suggestedParts = tokens.map((tok) => {
        if (/^(AND|OR|NOT)$/i.test(tok) || /^(site|title|category|body):/i.test(tok) || tok.startsWith("-")) {
          return tok;
        }
        const cleaned = tok.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, "").toLowerCase();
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
        const candidate = suggestedParts.join(" ");
        if (candidate.toLowerCase() !== parsed.raw.toLowerCase()) {
          didYouMean = candidate;
        }
      }
    }
    const categories = Array.from(matchedCatCounts.entries()).map(([name, count]) => ({ name, count })).sort((a, bItem) => bItem.count - a.count || a.name.localeCompare(bItem.name));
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
      rankConfig: activeConfig
    };
  }
  suggest(prefix, limit = 6) {
    const trimmed = prefix.trim();
    if (!trimmed) return [];
    const lastSpace = trimmed.lastIndexOf(" ");
    if (lastSpace === -1) {
      return this.trie.suggest(trimmed, limit);
    }
    const fullMatches = this.trie.suggest(trimmed, limit);
    if (fullMatches.length >= 3) return fullMatches;
    const head = trimmed.slice(0, lastSpace + 1);
    const tail = trimmed.slice(lastSpace + 1);
    const tailMatches = this.trie.suggest(tail, limit).map((m) => head + m);
    return Array.from(/* @__PURE__ */ new Set([...fullMatches, ...tailMatches])).slice(0, limit);
  }
  getStats() {
    const totalDocs = this.docs.size;
    const topTerms = Array.from(this.inverted.entries()).map(([term, bucket]) => ({
      term,
      sampleForm: this.pickSampleForm(bucket),
      df: bucket.postings.size,
      totalTf: bucket.totalTf,
      idf: Number(this.computeIdf(bucket.postings.size, totalDocs).toFixed(4))
    })).sort((a, b) => b.totalTf - a.totalTf || b.df - a.df).slice(0, 14);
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
      pageRankConverged: this.pageRank.converged
    };
  }
  getCategoryCounts() {
    const counts = /* @__PURE__ */ new Map();
    for (const doc of this.docs.values()) {
      counts.set(doc.category, (counts.get(doc.category) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }
  pickSampleForm(bucket) {
    let best = "";
    let bestCount = -1;
    for (const [form, count] of bucket.sampleForms.entries()) {
      if (count > bestCount) {
        bestCount = count;
        best = form;
      }
    }
    return best;
  }
  getTerms(filter = "", limit = 60) {
    const q = filter.trim().toLowerCase();
    const totalDocs = this.docs.size;
    const all = Array.from(this.inverted.entries()).map(([term, bucket]) => ({
      term,
      sampleForms: Array.from(bucket.sampleForms.entries()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([form]) => form),
      df: bucket.postings.size,
      totalTf: bucket.totalTf,
      idf: Number(this.computeIdf(bucket.postings.size, totalDocs).toFixed(4))
    })).filter((entry) => {
      if (!q) return true;
      return entry.term.includes(q) || entry.sampleForms.some((f) => f.includes(q));
    }).sort((a, b) => b.df - a.df || b.totalTf - a.totalTf || a.term.localeCompare(b.term));
    return { terms: all.slice(0, limit), total: all.length };
  }
  getPostingList(rawTerm) {
    const normalized = rawTerm.trim().toLowerCase();
    const stemmed = porterStem(normalized);
    const key = this.inverted.has(normalized) ? normalized : this.inverted.has(stemmed) ? stemmed : null;
    if (!key) return null;
    const bucket = this.inverted.get(key);
    const postings = Array.from(bucket.postings.values()).sort((a, b) => b.tf - a.tf);
    const enrichedPostings = postings.map((p) => {
      const doc = this.docs.get(p.docId);
      if (!doc) return null;
      return {
        ...p,
        title: doc.title,
        domain: doc.domain,
        url: doc.url,
        category: doc.category
      };
    }).filter((x) => x !== null);
    return {
      term: key,
      sampleForms: Array.from(bucket.sampleForms.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([form]) => form),
      df: postings.length,
      totalTf: bucket.totalTf,
      idf: Number(this.computeIdf(postings.length, this.docs.size).toFixed(4)),
      postings,
      enrichedPostings
    };
  }
  getDocumentDetail(id) {
    const doc = this.docs.get(id);
    if (!doc) return null;
    const record = this.forward.get(id);
    const inIds = this.pageRank.inlinks.get(id) ?? [];
    const outIds = this.pageRank.outlinks.get(id) ?? [];
    const topTerms = Array.from(record.termFrequencies.entries()).map(([term, tf]) => {
      const bucket = this.inverted.get(term);
      return {
        term,
        sampleForm: bucket ? this.pickSampleForm(bucket) : term,
        tf
      };
    }).sort((a, b) => b.tf - a.tf).slice(0, 12);
    return {
      ...doc,
      wordCount: record.wordCount,
      pageRank: Number((this.pageRank.scores.get(id) ?? 0).toFixed(5)),
      inlinkDocs: inIds.map((inId) => this.docs.get(inId)).filter((d) => Boolean(d)).map((d) => ({ id: d.id, title: d.title, domain: d.domain, url: d.url })),
      outlinkDocs: outIds.map((outId) => this.docs.get(outId)).filter((d) => Boolean(d)).map((d) => ({ id: d.id, title: d.title, domain: d.domain, url: d.url })),
      topTerms
    };
  }
  getDocumentSummaries() {
    return Array.from(this.docs.values()).map((doc) => ({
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
      indexedAt: doc.indexedAt
    })).sort((a, b) => b.pageRank - a.pageRank || a.title.localeCompare(b.title));
  }
  getLinkGraph() {
    const nodes = Array.from(this.docs.values()).map((doc) => ({
      id: doc.id,
      title: doc.title,
      domain: doc.domain,
      category: doc.category,
      pageRank: Number((this.pageRank.scores.get(doc.id) ?? 0).toFixed(5)),
      inlinks: this.pageRank.inlinks.get(doc.id)?.length ?? 0,
      outlinks: this.pageRank.outlinks.get(doc.id)?.length ?? 0,
      source: doc.source
    })).sort((a, b) => b.pageRank - a.pageRank);
    const edges = [];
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
      converged: this.pageRank.converged
    };
  }
};

// src/engine/seedCorpus.ts
var SEED_TIME = "2026-11-15T10:00:00.000Z";
function seed(id, url, domain, title, category, headings, body, outlinks) {
  return {
    id,
    url,
    domain,
    title,
    category,
    headings,
    body,
    summary: body.slice(0, 210),
    outlinks,
    source: "seed",
    indexedAt: SEED_TIME
  };
}
var SEED_CORPUS = [
  seed(
    "doc-inverted-index",
    "https://wiki-ir.org/inverted-index",
    "wiki-ir.org",
    "Inverted Index Architecture and Posting Lists",
    "Search & IR",
    ["Dictionary and Postings", "Positional Indexes for Phrase Search", "Compression with Gap Encoding"],
    'An inverted index is the core data structure behind every full-text search engine. Instead of scanning every document linearly, it maps each normalized term to a posting list of document identifiers containing that term, along with term frequency and token positions. Positional inverted indexes enable exact phrase queries like "inverted index" and proximity operators by checking adjacent offsets in memory. Production search engines sort posting lists by document ID so consecutive gaps stay small and compress well using variable-byte encoding or Elias delta codes. During query evaluation, intersecting sorted posting lists with skip pointers lets a search engine answer boolean AND queries in sub-millisecond latency.',
    [
      "https://wiki-ir.org/bm25-ranking",
      "https://wiki-ir.org/tokenization-stemming",
      "https://wiki-ir.org/query-parsing",
      "https://algo-press.edu/tries-prefix-trees",
      "https://systems.dev/lsm-trees"
    ]
  ),
  seed(
    "doc-bm25",
    "https://wiki-ir.org/bm25-ranking",
    "wiki-ir.org",
    "Okapi BM25 Probabilistic Ranking Function",
    "Search & IR",
    ["Term Frequency Saturation", "Document Length Normalization", "Tuning k1 and b Parameters"],
    "Okapi BM25 is the gold-standard lexical ranking function in modern information retrieval. It scores each document for a query using inverse document frequency (IDF) weighted by saturated term frequency and document length normalization. Unlike raw TF-IDF, where repeating a word ten times inflates relevance tenfold, BM25 applies a hyperbolic saturation curve controlled by k1 (typically 1.2 to 2.0). The parameter b (typically 0.75) controls how strongly long documents are penalized relative to the average document length across the corpus. Combining BM25 with field boosts for titles and headings and authority signals such as PageRank yields robust relevance across heterogeneous web pages.",
    [
      "https://wiki-ir.org/inverted-index",
      "https://wiki-ir.org/pagerank-algorithm",
      "https://wiki-ir.org/tfidf-foundations",
      "https://mathlib.org/probability-distributions"
    ]
  ),
  seed(
    "doc-pagerank",
    "https://wiki-ir.org/pagerank-algorithm",
    "wiki-ir.org",
    "PageRank: Link Graph Authority via Power Iteration",
    "Search & IR",
    ["Random Surfer Model", "Damping Factor and Dangling Nodes", "Convergence Criteria"],
    "PageRank measures the relative authority of pages inside a directed web link graph. Originally introduced by Larry Page and Sergey Brin, it models a random surfer who follows outgoing hyperlinks with probability d (usually 0.85) and teleports uniformly to any page with probability 1 minus d. Computing PageRank uses power iteration: each node starts with equal rank 1/N and repeatedly receives weighted shares from incoming links divided by each source node out-degree. Dangling nodes without outgoing links redistribute their rank mass evenly across the graph so total probability stays conserved at 1.0 until the L1 delta drops below tolerance.",
    [
      "https://wiki-ir.org/bm25-ranking",
      "https://wiki-ir.org/web-crawling-frontier",
      "https://mathlib.org/markov-chains",
      "https://algo-press.edu/graph-traversal-bfs-dfs"
    ]
  ),
  seed(
    "doc-tokenization",
    "https://wiki-ir.org/tokenization-stemming",
    "wiki-ir.org",
    "Tokenization, Stopword Filtering, and Porter Stemming",
    "Search & IR",
    ["Lexical Normalization", "How the Porter Stemmer Works", "Preserving Phrase Positions"],
    "Before a document enters an inverted index, a tokenizer splits raw text into discrete word tokens while tracking character offsets for snippet highlighting. Normalization lowercases text, strips possessive suffixes, and optionally removes high-frequency stopwords such as the, and, or of that carry little discriminating power. Stemming reduces inflected variants like searching, searched, and searches to the shared root search so queries match regardless of tense or plurality. Martin Porter 1980 five-step suffix stripping algorithm remains a fast, deterministic, rule-based stemmer for English search pipelines without needing statistical training data.",
    [
      "https://wiki-ir.org/inverted-index",
      "https://wiki-ir.org/query-parsing",
      "https://wiki-ir.org/snippet-generation",
      "https://algo-press.edu/edit-distance-spellcheck"
    ]
  ),
  seed(
    "doc-query-parser",
    "https://wiki-ir.org/query-parsing",
    "wiki-ir.org",
    "Building a Boolean and Phrase Query Parser",
    "Search & IR",
    ["Lexing Operators and Quotes", "Recursive Descent AST", "Field Filters like site: and title:"],
    'A search engine query parser transforms raw user text into an abstract syntax tree (AST) for deterministic evaluation. Recursive descent parsers cleanly handle operator precedence: parenthesized expressions bind tightest, followed by unary NOT and minus exclusions, implicit or explicit AND conjunctions, and OR disjunctions. Quoted strings bypass stopword removal so exact phrase queries retain words like "out of memory". Field qualifiers such as site:systems.dev, title:cache, and category:databases scope matching to specific inverted index zones or metadata filters while keeping invalid input graceful with clear syntax warnings.',
    [
      "https://wiki-ir.org/inverted-index",
      "https://wiki-ir.org/tokenization-stemming",
      "https://cs-notes.org/compilers-recursive-descent"
    ]
  ),
  seed(
    "doc-tfidf",
    "https://wiki-ir.org/tfidf-foundations",
    "wiki-ir.org",
    "TF-IDF Term Weighting in Vector Space Models",
    "Search & IR",
    ["Term Frequency", "Inverse Document Frequency", "Cosine Similarity"],
    "Term Frequency\u2013Inverse Document Frequency (TF-IDF) underpins classic vector space information retrieval. A term appearing frequently inside one document scores higher locally, while a term appearing in nearly every document across the corpus receives a low IDF weight. Documents and queries become sparse vectors, and cosine similarity measures the angle between them to ignore document length differences. Although BM25 improved on TF-IDF with saturation and explicit length normalization, TF-IDF remains fundamental for keyword extraction, document clustering, duplicate detection, and fast baseline search engines.",
    [
      "https://wiki-ir.org/bm25-ranking",
      "https://wiki-ir.org/inverted-index",
      "https://mathlib.org/linear-algebra-vectors"
    ]
  ),
  seed(
    "doc-crawler",
    "https://wiki-ir.org/web-crawling-frontier",
    "wiki-ir.org",
    "Designing a Polite Web Crawler and URL Frontier",
    "Search & IR",
    ["BFS Frontier Queue", "Politeness and SSRF Guards", "Canonical URL Deduplication"],
    "A web crawler discovers documents by fetching seed URLs, parsing HTML markup for readable content and hyperlinks, and pushing unseen links into a crawl frontier queue. Breadth-first traversal ensures broad domain coverage before descending deep into one site. Well-behaved crawlers enforce per-host politeness delays, honor content-type checks, cap response sizes, and canonicalize URLs by stripping fragments and trailing slashes to avoid duplicate indexing. Server-side crawlers exposed to user input must also validate schemes, resolve DNS records, and block private, loopback, and cloud metadata IP ranges across every redirect hop.",
    [
      "https://wiki-ir.org/pagerank-algorithm",
      "https://net-guide.io/http-fundamentals",
      "https://net-guide.io/dns-resolution",
      "https://webdocs.dev/html-parsing-sanitization"
    ]
  ),
  seed(
    "doc-snippet",
    "https://wiki-ir.org/snippet-generation",
    "wiki-ir.org",
    "Query-Biased Extractive Snippet Generation",
    "Search & IR",
    ["Passage Window Scoring", "Safe Term Highlighting", "Handling Missing Body Text"],
    "Good search results show why a page matched before the user clicks. Extractive snippet generation slides a fixed-width character window across document body text anchored on query term occurrences, rewarding windows that cover the greatest number of unique matched stems. After selecting the best passage aligned to word boundaries, the engine emits structured text segments marking matched tokens for highlighting. Emitting structured segments instead of raw HTML strings prevents cross-site scripting vulnerabilities when displaying crawled third-party web pages inside a browser search interface.",
    [
      "https://wiki-ir.org/tokenization-stemming",
      "https://wiki-ir.org/inverted-index",
      "https://webdocs.dev/xss-prevention-patterns"
    ]
  ),
  seed(
    "doc-trie",
    "https://algo-press.edu/tries-prefix-trees",
    "algo-press.edu",
    "Prefix Tries for Instant Query Autocomplete",
    "Algorithms",
    ["Character Edge Layout", "Frequency-Weighted Suggestions", "Memory vs Latency Tradeoffs"],
    "A trie, or prefix tree, stores strings by sharing common prefixes along root-to-node paths. Searching for all words starting with a prefix of length k takes O(k) time to descend to the prefix node, independent of dictionary size. Search engines insert indexed vocabulary terms and popular query bigrams into a trie weighted by frequency, returning top autocomplete completions on every keystroke in under a millisecond. Compressed radix trees merge single-child chains to reduce memory overhead for large vocabularies spanning millions of indexed documents.",
    [
      "https://wiki-ir.org/inverted-index",
      "https://algo-press.edu/edit-distance-spellcheck",
      "https://algo-press.edu/bloom-filters"
    ]
  ),
  seed(
    "doc-edit-distance",
    "https://algo-press.edu/edit-distance-spellcheck",
    "algo-press.edu",
    "Damerau-Levenshtein Distance and Spell Correction",
    "Algorithms",
    ["Insertion Deletion Substitution Transposition", "Dynamic Programming Matrix", "Did You Mean Ranking"],
    'Spelling correction powers "Did you mean?" suggestions whenever a search query contains a typo or transposed letters. Damerau-Levenshtein edit distance counts the minimum number of insertions, deletions, substitutions, and adjacent character transpositions required to transform one word into another. A classic dynamic programming grid computes exact distance in O(mn) time. To avoid comparing against every rare word blindly, search engines filter candidates by length difference, restrict maximum edit distance to 1 or 2, and break ties using corpus term frequency so common vocabulary terms win.',
    [
      "https://algo-press.edu/tries-prefix-trees",
      "https://wiki-ir.org/tokenization-stemming",
      "https://algo-press.edu/dynamic-programming-intro"
    ]
  ),
  seed(
    "doc-bloom",
    "https://algo-press.edu/bloom-filters",
    "algo-press.edu",
    "Bloom Filters: Probabilistic Set Membership",
    "Algorithms",
    ["Bit Arrays and k Hash Functions", "False Positive Probability", "Search Engine and Crawler Uses"],
    "A Bloom filter is a compact bit array that answers whether an element might be in a set or is definitely absent. Inserting a key flips k bits computed by independent hash functions; querying checks whether all k bits are set. Zero false negatives are guaranteed, while a tunable false-positive rate trades space for accuracy. Web crawlers rely on Bloom filters to deduplicate billions of discovered URLs in memory, and storage engines like LSM-trees place one Bloom filter per SSTable file to skip unnecessary disk reads during point lookups.",
    [
      "https://systems.dev/lsm-trees",
      "https://wiki-ir.org/web-crawling-frontier",
      "https://algo-press.edu/hash-tables-collisions"
    ]
  ),
  seed(
    "doc-kmp",
    "https://algo-press.edu/kmp-string-matching",
    "algo-press.edu",
    "Knuth-Morris-Pratt Linear-Time String Matching",
    "Algorithms",
    ["Longest Proper Prefix Suffix Table", "Avoiding Backtracking", "Comparing with Inverted Indexes"],
    "The Knuth-Morris-Pratt (KMP) algorithm locates occurrences of a pattern inside text in guaranteed O(n + m) time without backtracking the text pointer. It precomputes a failure table (LPS array) telling the matcher how far to shift the pattern when a mismatch occurs after partial progress. While full-text search engines use inverted indexes to skip non-matching documents altogether, linear string matchers like KMP, Boyer-Moore, and Aho-Corasick remain essential for scanning inside single documents, log viewers, code search, and multi-pattern keyword filters.",
    [
      "https://wiki-ir.org/inverted-index",
      "https://algo-press.edu/tries-prefix-trees"
    ]
  ),
  seed(
    "doc-graphs",
    "https://algo-press.edu/graph-traversal-bfs-dfs",
    "algo-press.edu",
    "Graph Traversal: Breadth-First and Depth-First Search",
    "Algorithms",
    ["Queue vs Stack Exploration", "Shortest Paths in Unweighted Graphs", "Cycle Detection"],
    "Graphs model linked web pages, dependency trees, social networks, and road maps. Breadth-first search (BFS) explores vertices layer by layer using a FIFO queue, naturally finding shortest hop paths and driving polite web crawler frontiers. Depth-first search (DFS) plunges down each branch via recursion or an explicit stack, making it ideal for topological sorting, cycle detection, and finding strongly connected components across web link graphs. Both traversals run in O(V + E) linear time using adjacency lists.",
    [
      "https://wiki-ir.org/pagerank-algorithm",
      "https://wiki-ir.org/web-crawling-frontier",
      "https://algo-press.edu/dijkstra-shortest-path"
    ]
  ),
  seed(
    "doc-dijkstra",
    "https://algo-press.edu/dijkstra-shortest-path",
    "algo-press.edu",
    "Dijkstra Shortest Path and Priority Queues",
    "Algorithms",
    ["Greedy Edge Relaxation", "Binary Heaps and Complexity", "A* Heuristic Extension"],
    "Dijkstra algorithm solves the single-source shortest path problem on graphs with non-negative edge weights. By maintaining a min-priority queue of frontier vertices ordered by tentative distance, it greedily settles the closest unvisited vertex and relaxes all outgoing edges. Using a binary heap yields O((V + E) log V) runtime. Adding an admissible distance heuristic transforms Dijkstra into A* search, pruning irrelevant branches during map routing and game pathfinding.",
    [
      "https://algo-press.edu/graph-traversal-bfs-dfs",
      "https://algo-press.edu/hash-tables-collisions"
    ]
  ),
  seed(
    "doc-hash-tables",
    "https://algo-press.edu/hash-tables-collisions",
    "algo-press.edu",
    "Hash Tables, Open Addressing, and Load Factors",
    "Algorithms",
    ["Separate Chaining vs Linear Probing", "Robin Hood Hashing", "Consistent Hashing Preview"],
    "Hash tables provide average O(1) lookup, insertion, and deletion by mapping keys through a hash function into array slots. Collisions are resolved either via separate chaining with linked lists or open addressing strategies such as linear probing, quadratic probing, and Robin Hood hashing. Keeping the load factor below roughly 0.75 before resizing prevents clustering slowdowns. Search engine dictionaries, document forward indexes, and HTTP caches all rely on carefully tuned hash maps for low-latency lookups.",
    [
      "https://algo-press.edu/bloom-filters",
      "https://systems.dev/consistent-hashing",
      "https://wiki-ir.org/inverted-index"
    ]
  ),
  seed(
    "doc-dp",
    "https://algo-press.edu/dynamic-programming-intro",
    "algo-press.edu",
    "Dynamic Programming: Memoization and Tabulation",
    "Algorithms",
    ["Optimal Substructure", "Overlapping Subproblems", "Space Optimization"],
    "Dynamic programming decomposes complex optimization problems into overlapping subproblems whose solutions are stored rather than recomputed. Top-down memoization wraps natural recursion with a cache table, while bottom-up tabulation fills an array iteratively in dependency order. Edit distance spell checking, sequence alignment, knapsack packing, and shortest path algorithms all exploit optimal substructure to turn exponential brute force searches into tractable polynomial-time algorithms.",
    [
      "https://algo-press.edu/edit-distance-spellcheck",
      "https://algo-press.edu/kmp-string-matching"
    ]
  ),
  seed(
    "doc-lsm",
    "https://systems.dev/lsm-trees",
    "systems.dev",
    "Log-Structured Merge Trees for Write-Heavy Storage",
    "Systems",
    ["Memtable and Write-Ahead Log", "SSTable Compaction", "Read Amplification and Bloom Filters"],
    "Log-structured merge trees (LSM-trees) optimize storage engines for high write throughput by turning random updates into sequential appends. Incoming writes land in a sorted in-memory memtable backed by a sequential write-ahead log (WAL) for crash durability. When the memtable fills, it flushes immutably to disk as a sorted string table (SSTable). Background compaction merges overlapping SSTables to reclaim overwritten keys and bound read amplification, while per-file Bloom filters and sparse indexes accelerate lookups. Modern search indexes and key-value databases like RocksDB and Lucene segments share this immutable-segment architecture.",
    [
      "https://algo-press.edu/bloom-filters",
      "https://systems.dev/btree-vs-lsm",
      "https://systems.dev/write-ahead-logging",
      "https://wiki-ir.org/inverted-index"
    ]
  ),
  seed(
    "doc-btree",
    "https://systems.dev/btree-vs-lsm",
    "systems.dev",
    "B-Trees vs LSM-Trees in Modern Databases",
    "Systems",
    ["In-Place Page Updates", "Range Scan Locality", "Choosing the Right Engine"],
    "Relational databases like PostgreSQL and MySQL traditionally rely on B+ trees for indexing. Each B+ tree node aligns with a fixed disk page (typically 8 KB or 16 KB), keeping tree height shallow so point reads touch only three or four pages and range scans traverse linked leaf nodes sequentially. LSM-trees excel at write-intensive workloads, time-series ingestion, and immutable search segments, whereas B-trees offer predictable read latency without compaction pauses. Comparing write amplification, read amplification, and space amplification clarifies which layout fits each workload.",
    [
      "https://systems.dev/lsm-trees",
      "https://systems.dev/postgres-mvcc",
      "https://systems.dev/write-ahead-logging"
    ]
  ),
  seed(
    "doc-wal",
    "https://systems.dev/write-ahead-logging",
    "systems.dev",
    "Write-Ahead Logging and Crash Recovery",
    "Systems",
    ["Durability Before Mutation", "Checkpoints and Log Truncation", "fsync Tradeoffs"],
    "Write-ahead logging (WAL) guarantees atomicity and durability when power fails mid-transaction. Before modifying any data page or in-memory index structure, the storage engine appends a description of the change to a sequential log file and flushes it with fsync. After a crash, recovery replays committed records and rolls back incomplete transactions to restore a consistent state. Periodic checkpoints bound replay time so restarts stay fast even under sustained write loads.",
    [
      "https://systems.dev/lsm-trees",
      "https://systems.dev/btree-vs-lsm",
      "https://systems.dev/raft-consensus"
    ]
  ),
  seed(
    "doc-cache",
    "https://systems.dev/caching-strategies",
    "systems.dev",
    "Caching Strategies: LRU, LFU, and Query Caches",
    "Systems",
    ["Cache-Aside vs Write-Through", "Eviction Policies", "Preventing Cache Stampedes"],
    "Effective caching cuts tail latency dramatically across web services and search engines. Popular query strings follow a Zipfian power-law distribution where a small fraction of queries account for most traffic, making an LRU (least recently used) or W-TinyLFU cache extraordinarily effective. Cache-aside lets applications populate missing entries lazily, while write-through updates both cache and backing store synchronously. Request coalescing and randomized TTL jitter prevent cache stampedes when a hot entry expires under heavy concurrent load.",
    [
      "https://systems.dev/consistent-hashing",
      "https://wiki-ir.org/inverted-index",
      "https://net-guide.io/http-caching-headers"
    ]
  ),
  seed(
    "doc-consistent-hash",
    "https://systems.dev/consistent-hashing",
    "systems.dev",
    "Consistent Hashing and Distributed Sharding",
    "Systems",
    ["Hash Ring Layout", "Virtual Nodes for Balance", "Rebalancing Minimal Keys"],
    "When sharding a cache or distributed search index across N servers, naive modulo hashing (hash(key) mod N) remaps nearly every key whenever a node joins or leaves. Consistent hashing maps both keys and nodes onto a circular hash ring so adding or removing a machine relocates only roughly 1/N of keys. Assigning multiple virtual nodes per physical server smooths load distribution across heterogeneous hardware and avoids hot shards.",
    [
      "https://systems.dev/caching-strategies",
      "https://algo-press.edu/hash-tables-collisions",
      "https://systems.dev/raft-consensus"
    ]
  ),
  seed(
    "doc-raft",
    "https://systems.dev/raft-consensus",
    "systems.dev",
    "Raft Consensus: Leader Election and Log Replication",
    "Systems",
    ["Terms and Heartbeats", "Majority Quorums", "Safety Guarantees"],
    "Raft is a distributed consensus algorithm designed to be easier to reason about than Paxos while delivering identical fault-tolerance guarantees. Nodes operate as leader, follower, or candidate across monotonically increasing terms. When a follower stops receiving leader heartbeats, it starts an election requiring votes from a strict majority quorum. All state changes flow through the leader replicated log and commit only once persisted by a majority, guaranteeing split-brain prevention across network partitions.",
    [
      "https://systems.dev/write-ahead-logging",
      "https://systems.dev/consistent-hashing",
      "https://systems.dev/cap-theorem"
    ]
  ),
  seed(
    "doc-cap",
    "https://systems.dev/cap-theorem",
    "systems.dev",
    "CAP Theorem and PACELC Tradeoffs in Practice",
    "Systems",
    ["Consistency vs Availability", "Network Partitions", "Latency in Normal Operation"],
    "The CAP theorem states that during a network partition, a distributed data store must choose between linearizable consistency and continuous availability for every non-failing node. Because real networks drop packets, systems cannot opt out of partition tolerance. The PACELC extension adds that even when networks are healthy, engineers trade latency against consistency. Distributed search clusters frequently favor availability and eventual consistency for index updates so queries remain responsive during shard replication.",
    [
      "https://systems.dev/raft-consensus",
      "https://systems.dev/consistent-hashing"
    ]
  ),
  seed(
    "doc-mvcc",
    "https://systems.dev/postgres-mvcc",
    "systems.dev",
    "Multi-Version Concurrency Control (MVCC) Explained",
    "Systems",
    ["Snapshot Isolation", "Readers Never Block Writers", "Vacuum and Garbage Collection"],
    "Multi-Version Concurrency Control allows concurrent readers and writers to operate without taking heavy table locks. Instead of overwriting rows in place, MVCC appends new row versions tagged with transaction IDs so each reader sees a consistent snapshot from the moment its query began. Periodic vacuuming reclaims obsolete dead tuples once no active transaction needs them, keeping disk usage bounded and query scans fast.",
    [
      "https://systems.dev/btree-vs-lsm",
      "https://systems.dev/sql-query-planning"
    ]
  ),
  seed(
    "doc-sql-plan",
    "https://systems.dev/sql-query-planning",
    "systems.dev",
    "SQL Query Optimization and Execution Plans",
    "Systems",
    ["Cost-Based Optimizers", "Nested Loop, Hash, and Merge Joins", "Composite Index Ordering"],
    "A relational query planner converts declarative SQL into a physical tree of scan, filter, sort, and join operators. Using table cardinality statistics and value histograms, the cost-based optimizer compares sequential scans against B-tree index lookups and selects between nested loop, hash join, and sort-merge join algorithms. Ordering columns inside composite indexes by equality predicates before range predicates maximizes selectivity and avoids costly filesorts.",
    [
      "https://systems.dev/btree-vs-lsm",
      "https://systems.dev/postgres-mvcc",
      "https://wiki-ir.org/query-parsing"
    ]
  ),
  seed(
    "doc-http",
    "https://net-guide.io/http-fundamentals",
    "net-guide.io",
    "HTTP/2, HTTP/3, and Multiplexed Web Transport",
    "Networking",
    ["Request Methods and Status Codes", "Header Compression and Streams", "QUIC over UDP"],
    "HTTP powers communication between browsers, APIs, and web crawlers. HTTP/1.1 suffered from head-of-line blocking over sequential TCP connections. HTTP/2 introduced binary framing, HPACK header compression, and multiplexed streams over a single TLS connection. HTTP/3 goes further by migrating transport to QUIC over UDP, eliminating TCP head-of-line blocking during packet loss and cutting connection handshake latency with 0-RTT resumption.",
    [
      "https://net-guide.io/dns-resolution",
      "https://net-guide.io/tls-handshake",
      "https://net-guide.io/http-caching-headers",
      "https://wiki-ir.org/web-crawling-frontier"
    ]
  ),
  seed(
    "doc-dns",
    "https://net-guide.io/dns-resolution",
    "net-guide.io",
    "How DNS Resolution Works Step by Step",
    "Networking",
    ["Recursive Resolvers and Root Hints", "Authoritative Nameservers", "TTL Caching and Security"],
    "Every web request begins by translating a human-readable domain name into an IP address through the Domain Name System (DNS). A stub resolver queries a recursive resolver, which walks the hierarchy from root servers to top-level domain servers and finally to the authoritative nameserver holding the A, AAAA, or CNAME record. Responses carry a time-to-live (TTL) enabling hierarchical caching. Search crawlers verify resolved IPs immediately before opening sockets to avoid DNS rebinding attacks targeting private networks.",
    [
      "https://net-guide.io/http-fundamentals",
      "https://wiki-ir.org/web-crawling-frontier",
      "https://net-guide.io/tls-handshake"
    ]
  ),
  seed(
    "doc-tls",
    "https://net-guide.io/tls-handshake",
    "net-guide.io",
    "TLS 1.3 Handshake and Forward Secrecy",
    "Networking",
    ["One Round-Trip Key Exchange", "Certificate Chains", "AEAD Symmetric Encryption"],
    "Transport Layer Security (TLS) encrypts web traffic and authenticates server identities using X.509 certificate chains rooted in trusted certificate authorities. TLS 1.3 streamlined the handshake to a single round trip using ephemeral Diffie-Hellman key exchange, guaranteeing perfect forward secrecy even if a server private key leaks later. After negotiation, both sides switch to fast authenticated encryption ciphers such as AES-GCM or ChaCha20-Poly1305.",
    [
      "https://net-guide.io/http-fundamentals",
      "https://webdocs.dev/xss-prevention-patterns"
    ]
  ),
  seed(
    "doc-http-cache",
    "https://net-guide.io/http-caching-headers",
    "net-guide.io",
    "HTTP Caching with ETag and Cache-Control",
    "Networking",
    ["Freshness vs Validation", "Conditional GET Requests", "Stale-While-Revalidate"],
    "HTTP caching headers reduce bandwidth and let crawlers avoid re-downloading unchanged web pages. Cache-Control directives like max-age, immutable, and public govern how long responses stay fresh in browsers and CDNs. When stale, clients send conditional requests with If-None-Match (ETag) or If-Modified-Since so servers can reply with a lightweight 304 Not Modified response rather than re-transmitting the entire HTML body.",
    [
      "https://net-guide.io/http-fundamentals",
      "https://systems.dev/caching-strategies",
      "https://wiki-ir.org/web-crawling-frontier"
    ]
  ),
  seed(
    "doc-html-parse",
    "https://webdocs.dev/html-parsing-sanitization",
    "webdocs.dev",
    "HTML Parsing and Safe Content Extraction",
    "Web Engineering",
    ["Removing Scripts and Boilerplate", "Entity Decoding", "Resolving Relative URLs"],
    "Extracting clean text from real-world HTML requires stripping non-prose tags including script, style, noscript, svg, and template blocks before removing markup tags. Boilerplate navigation bars, headers, and footers should be down-weighted or excluded in favor of semantic main and article landmarks so search snippets stay relevant. Decoding named and numeric HTML entities turns markup back into readable punctuation, while resolving relative anchor hrefs against the document base URL builds accurate crawl graphs.",
    [
      "https://wiki-ir.org/web-crawling-frontier",
      "https://webdocs.dev/xss-prevention-patterns",
      "https://wiki-ir.org/snippet-generation"
    ]
  ),
  seed(
    "doc-xss",
    "https://webdocs.dev/xss-prevention-patterns",
    "webdocs.dev",
    "Cross-Site Scripting Prevention and Safe Rendering",
    "Web Engineering",
    ["Context-Aware Escaping", "Structured Rendering Over Raw HTML", "URL Scheme Allowlists"],
    "Cross-site scripting (XSS) occurs when untrusted text executes as script inside a victim browser. Search engines are prime targets because they display snippets, titles, and links harvested from arbitrary web pages. Defenses start with rendering structured plain text through framework bindings rather than innerHTML or raw HTML injection. Dynamic links must validate URL schemes against an explicit allowlist of http and https, blocking javascript: and data: payloads completely.",
    [
      "https://webdocs.dev/html-parsing-sanitization",
      "https://wiki-ir.org/snippet-generation",
      "https://net-guide.io/tls-handshake"
    ]
  ),
  seed(
    "doc-markov",
    "https://mathlib.org/markov-chains",
    "mathlib.org",
    "Markov Chains and Stationary Distributions",
    "Mathematics",
    ["Transition Matrices", "Irreducibility and Aperiodicity", "Connection to PageRank"],
    "A Markov chain models random transitions between states where the next state depends solely on the current state. When represented as a stochastic transition matrix P, a chain that is irreducible and aperiodic converges to a unique stationary distribution satisfying pi = pi P regardless of starting vector. PageRank constructs precisely such an ergodic Markov chain over the web graph by blending hyperlink transitions with random teleportation, guaranteeing rapid power-iteration convergence.",
    [
      "https://wiki-ir.org/pagerank-algorithm",
      "https://mathlib.org/linear-algebra-vectors",
      "https://mathlib.org/probability-distributions"
    ]
  ),
  seed(
    "doc-linalg",
    "https://mathlib.org/linear-algebra-vectors",
    "mathlib.org",
    "Vectors, Dot Products, and Cosine Similarity",
    "Mathematics",
    ["Norms and Angles", "Sparse Vector Storage", "Eigenvectors in Ranking"],
    "Linear algebra provides the geometry behind modern search and recommendation engines. Representing documents as sparse term-weight vectors enables fast dot products and cosine similarity calculations measuring semantic overlap independent of length. Eigenvectors reveal dominant structural modes inside graphs: the principal eigenvector of the Google matrix gives every page stationary PageRank authority score.",
    [
      "https://wiki-ir.org/tfidf-foundations",
      "https://mathlib.org/markov-chains"
    ]
  ),
  seed(
    "doc-prob",
    "https://mathlib.org/probability-distributions",
    "mathlib.org",
    "Zipf Law, Power Laws, and Term Distributions",
    "Mathematics",
    ["Natural Language Skew", "Heavy Tails in Search Queries", "Implications for Indexing"],
    "Word frequencies in natural language follow Zipf law: the rank-r most frequent word appears roughly 1/r as often as the most common word. A tiny set of stopwords accounts for over a third of all tokens, while half of a vocabulary may occur only once. Search engines exploit this extreme skew everywhere\u2014stopword lists shrink posting lists, variable-byte coding compresses frequent gaps, LRU caches absorb hot queries, and BM25 IDF weights down-rank ubiquitous terms automatically.",
    [
      "https://wiki-ir.org/bm25-ranking",
      "https://systems.dev/caching-strategies",
      "https://mathlib.org/markov-chains"
    ]
  ),
  seed(
    "doc-compiler",
    "https://cs-notes.org/compilers-recursive-descent",
    "cs-notes.org",
    "Recursive Descent Parsing and Operator Precedence",
    "Algorithms",
    ["Grammar Productions", "Predictive Lookahead", "AST Evaluation"],
    "Recursive descent is a clear, maintainable top-down parsing technique where each grammar rule maps directly to a function. By layering rules from lowest precedence (OR) to highest precedence (parentheses, phrases, unary NOT), a parser constructs unambiguous abstract syntax trees without external generator tools. Clean lookahead tokens let the parser recover gracefully from unclosed quotes or stray operators in interactive tools like search bars and calculators.",
    [
      "https://wiki-ir.org/query-parsing",
      "https://algo-press.edu/graph-traversal-bfs-dfs"
    ]
  ),
  seed(
    "doc-search-eval",
    "https://cs-notes.org/evaluation-precision-recall-ndcg",
    "cs-notes.org",
    "Evaluating Search Quality: Precision, Recall, and NDCG",
    "Search & IR",
    ["Precision vs Recall Curves", "Mean Reciprocal Rank", "Discounted Cumulative Gain"],
    "Building a ranking algorithm means measuring whether changes actually improve results. Precision measures the fraction of returned documents that are relevant, while recall measures the fraction of all relevant documents retrieved. Because users rarely look past the first page, rank-aware metrics matter most: Mean Reciprocal Rank (MRR) scores the position of the first relevant result, and Normalized Discounted Cumulative Gain (NDCG) awards graded relevance discounted logarithmically with rank position.",
    [
      "https://wiki-ir.org/bm25-ranking",
      "https://wiki-ir.org/pagerank-algorithm",
      "https://wiki-ir.org/tfidf-foundations"
    ]
  )
];

// src/server/liveSearch.ts
import crypto from "node:crypto";

// src/engine/metaParser.ts
function unwrapCdata(input) {
  return input.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}
function cleanXmlText(input) {
  const withoutCdata = unwrapCdata(input);
  const decodedOnce = decodeHtmlEntities(withoutCdata);
  const withoutBlocks = decodedOnce.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  const withoutTags = withoutBlocks.replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withoutTags).replace(/\s+/g, " ").trim();
}
function extractTag(block, tagName) {
  const re = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = re.exec(block);
  return m ? m[1] : null;
}
function parseRssItems(xml, limit = 15) {
  const items = [];
  const itemRegex = /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let match;
  while ((match = itemRegex.exec(xml)) !== null && items.length < limit) {
    const block = match[1];
    const rawTitle = extractTag(block, "title");
    const rawLink = extractTag(block, "link");
    const rawDesc = extractTag(block, "description");
    const rawDate = extractTag(block, "pubDate");
    const rawSource = extractTag(block, "source");
    const title = rawTitle ? cleanXmlText(rawTitle) : "";
    const link = rawLink ? decodeHtmlEntities(unwrapCdata(rawLink)).trim() : "";
    if (!title || !link || !/^https?:\/\//i.test(link)) {
      continue;
    }
    const description = rawDesc ? cleanXmlText(rawDesc).slice(0, 320) : "";
    const pubDate = rawDate ? cleanXmlText(rawDate) : void 0;
    const source = rawSource ? cleanXmlText(rawSource) : void 0;
    items.push({ title, link, description, pubDate, source });
  }
  return items;
}
var SOURCE_AUTHORITY = {
  wikipedia: 1.6,
  web: 1.35,
  local: 1.25,
  stackoverflow: 1.3,
  github: 1.2,
  news: 1.15,
  hackernews: 1.05,
  book: 1
};
function rankUnifiedResults(query, candidates, limit = 25) {
  if (candidates.length === 0) return [];
  const queryTokens = tokenizeForIndex(query, { removeStopwords: true, stem: true });
  const queryStems = Array.from(new Set(queryTokens.map((t) => t.term)));
  const rawLower = query.trim().toLowerCase();
  const deduped = /* @__PURE__ */ new Map();
  for (const cand of candidates) {
    if (!/^https?:\/\//i.test(cand.url)) continue;
    const key = normalizeUrl(cand.url).toLowerCase();
    const existing = deduped.get(key);
    if (existing) {
      existing.seenCount += 1;
      if (cand.snippet.length > existing.item.snippet.length) {
        existing.item = {
          ...existing.item,
          snippet: cand.snippet,
          thumbnailUrl: existing.item.thumbnailUrl || cand.thumbnailUrl
        };
      }
    } else {
      deduped.set(key, { item: cand, seenCount: 1 });
    }
  }
  const entries = Array.from(deduped.values());
  const nDocs = entries.length;
  const docTokenCache = /* @__PURE__ */ new Map();
  const dfMap = /* @__PURE__ */ new Map();
  for (const { item } of entries) {
    const titleToks = tokenizeForIndex(item.title, { removeStopwords: true, stem: true });
    const bodyToks = tokenizeForIndex(`${item.title} ${item.snippet} ${item.domain}`, {
      removeStopwords: true,
      stem: true
    });
    const titleStems = new Set(titleToks.map((t) => t.term));
    const bodyTf = /* @__PURE__ */ new Map();
    for (const t of bodyToks) {
      bodyTf.set(t.term, (bodyTf.get(t.term) ?? 0) + 1);
    }
    for (const stem of bodyTf.keys()) {
      dfMap.set(stem, (dfMap.get(stem) ?? 0) + 1);
    }
    docTokenCache.set(item.id, { titleStems, bodyTf, len: Math.max(1, bodyToks.length) });
  }
  const avgdl = Array.from(docTokenCache.values()).reduce((sum, d) => sum + d.len, 0) / Math.max(1, nDocs);
  const k1 = 1.4;
  const b = 0.7;
  const ranked = entries.map(({ item, seenCount }, origIdx) => {
    const info = docTokenCache.get(item.id);
    let bm25Score = 0;
    let titleMatches = 0;
    const matchedTerms = [];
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
        bm25Score += idf * (weightedTf * (k1 + 1) / (weightedTf + k1 * norm));
      }
    }
    const exactPhraseBonus = rawLower.length >= 3 && item.title.toLowerCase().includes(rawLower) ? 1.5 : rawLower.length >= 3 && item.snippet.toLowerCase().includes(rawLower) ? 0.65 : 0;
    const positionPrior = Math.max(0, 1.2 - origIdx * 0.04);
    const titleMatchRatio = queryStems.length > 0 ? titleMatches / queryStems.length : 0;
    const sourceAuthority = SOURCE_AUTHORITY[item.source] ?? 1;
    const consensusBoost = (seenCount - 1) * 1.4;
    const totalScore = bm25Score + exactPhraseBonus + positionPrior + sourceAuthority + consensusBoost + titleMatchRatio * 1.1;
    return {
      ...item,
      domain: item.domain || safeDomainFromUrl(item.url),
      ranking: {
        bm25Score: Number((bm25Score + exactPhraseBonus).toFixed(3)),
        titleMatchRatio: Number(titleMatchRatio.toFixed(2)),
        sourceAuthority: Number(sourceAuthority.toFixed(2)),
        consensusBoost: Number(consensusBoost.toFixed(2)),
        totalScore: Number(totalScore.toFixed(3)),
        matchedTerms
      }
    };
  });
  ranked.sort((a, bItem) => bItem.ranking.totalScore - a.ranking.totalScore);
  return ranked.slice(0, limit);
}
function describeWmoWeatherCode(code) {
  if (code === 0) return "Clear sky";
  if (code === 1) return "Mainly clear";
  if (code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 65) return "Rain";
  if (code === 66 || code === 67) return "Freezing rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Fair";
}
function isSpaceSplitOnly(original, candidate) {
  return original.toLowerCase().replace(/\s+/g, "") === candidate.toLowerCase().replace(/\s+/g, "");
}
function isCloseFuzzyEdit(original, candidate) {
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
function chooseSpellCorrection(input) {
  const orig = input.query.trim();
  const origLower = orig.toLowerCase();
  if (orig.length < 3 || orig.includes('"') || /(?:site|title|body|category):/i.test(orig) || /\b(AND|OR|NOT)\b/.test(orig)) {
    return { suggestion: null, shouldAutoCorrect: false };
  }
  const isValidCandidate = (cand) => {
    if (!cand) return false;
    const trimmed = cand.trim();
    if (!trimmed || trimmed.toLowerCase() === origLower) return false;
    if (isSpaceSplitOnly(orig, trimmed)) return false;
    return true;
  };
  const wikiSug = isValidCandidate(input.wikiSuggestion) ? input.wikiSuggestion.trim() : null;
  const hits = input.wikiTotalHits;
  if (wikiSug && hits !== null && hits < 150) {
    if (hits <= 15 || isCloseFuzzyEdit(orig, wikiSug)) {
      return { suggestion: wikiSug, shouldAutoCorrect: true };
    }
    return { suggestion: wikiSug, shouldAutoCorrect: false };
  }
  if (hits !== null && hits >= 150) {
    return { suggestion: null, shouldAutoCorrect: false };
  }
  if (isValidCandidate(input.localSuggestion) && isCloseFuzzyEdit(orig, input.localSuggestion)) {
    return { suggestion: input.localSuggestion.trim(), shouldAutoCorrect: true };
  }
  for (const cand of input.ddgSuggestions) {
    if (isValidCandidate(cand) && isCloseFuzzyEdit(orig, cand)) {
      return { suggestion: cand.trim(), shouldAutoCorrect: true };
    }
  }
  return { suggestion: null, shouldAutoCorrect: false };
}

// src/engine/smartAnswers.ts
var MATH_CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
  tau: Math.PI * 2
};
var MATH_FUNCTIONS = {
  sqrt: (x) => Math.sqrt(x),
  abs: (x) => Math.abs(x),
  round: (x) => Math.round(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  ln: (x) => Math.log(x),
  log: (x) => Math.log10(x),
  exp: (x) => Math.exp(x)
};
function evaluateMathExpression(raw) {
  let expr = raw.trim().toLowerCase();
  if (!expr || expr.length > 100) return null;
  expr = expr.replace(/^(calculate|calc|compute|evaluate|what\s+is|what's)\s+/i, "").replace(/[=?]+$/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\bplus\b/g, "+").replace(/\bminus\b/g, "-").replace(/\btimes\b/g, "*").replace(/\bdivided\s+by\b/g, "/").replace(/(\d),(\d{3})/g, "$1$2").trim();
  const pctOf = /^(-?\d+(?:\.\d+)?)\s*%\s*of\s*(-?\d+(?:\.\d+)?)$/.exec(expr);
  if (pctOf) {
    const val = Number(pctOf[1]) * Number(pctOf[2]) / 100;
    return Number.isFinite(val) ? Number(val.toPrecision(12)) : null;
  }
  if (!/\d/.test(expr)) return null;
  if (!/[+\-*/^%()]|\b(sqrt|abs|round|floor|ceil|sin|cos|tan|ln|log|exp|pi)\b/.test(expr)) {
    return null;
  }
  if (!/^[0-9a-z+\-*/^%().,\s]+$/.test(expr)) return null;
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[0-9.]/.test(expr[j])) j += 1;
      const numStr = expr.slice(i, j);
      const num = Number(numStr);
      if (!Number.isFinite(num)) return null;
      tokens.push({ t: "num", v: num });
      i = j;
      continue;
    }
    if (/[a-z]/.test(ch)) {
      let j = i;
      while (j < expr.length && /[a-z]/.test(expr[j])) j += 1;
      const id = expr.slice(i, j);
      if (!(id in MATH_CONSTANTS) && !(id in MATH_FUNCTIONS)) return null;
      tokens.push({ t: "id", v: id });
      i = j;
      continue;
    }
    if ("+-*/^%()".includes(ch)) {
      tokens.push({ t: "op", v: ch });
      i += 1;
      continue;
    }
    return null;
  }
  if (tokens.length === 0) return null;
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = () => tokens[pos++];
  function parseAddSub() {
    let left = parseMulDiv();
    if (left === null) return null;
    while (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = eat().v;
      const right = parseMulDiv();
      if (right === null) return null;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }
  function parseMulDiv() {
    let left = parsePow();
    if (left === null) return null;
    while (peek()?.t === "op" && (peek().v === "*" || peek().v === "/" || peek().v === "%")) {
      const op = eat().v;
      const right = parsePow();
      if (right === null) return null;
      if (op === "*") left *= right;
      else if (op === "/") {
        if (right === 0) return null;
        left /= right;
      } else {
        if (right === 0) return null;
        left %= right;
      }
    }
    return left;
  }
  function parsePow() {
    const base = parseUnary();
    if (base === null) return null;
    if (peek()?.t === "op" && peek().v === "^") {
      eat();
      const exp = parsePow();
      if (exp === null) return null;
      return Math.pow(base, exp);
    }
    return base;
  }
  function parseUnary() {
    if (peek()?.t === "op" && (peek().v === "+" || peek().v === "-")) {
      const op = eat().v;
      const val = parseUnary();
      if (val === null) return null;
      return op === "-" ? -val : val;
    }
    return parsePrimary();
  }
  function parsePrimary() {
    const tok = peek();
    if (!tok) return null;
    if (tok.t === "num") {
      eat();
      return tok.v;
    }
    if (tok.t === "id") {
      eat();
      if (tok.v in MATH_CONSTANTS) {
        return MATH_CONSTANTS[tok.v];
      }
      const fn = MATH_FUNCTIONS[tok.v];
      if (!fn || peek()?.t !== "op" || peek().v !== "(") return null;
      eat();
      const arg = parseAddSub();
      if (arg === null || peek()?.t !== "op" || peek().v !== ")") return null;
      eat();
      const result = fn(arg);
      return Number.isFinite(result) ? result : null;
    }
    if (tok.t === "op" && tok.v === "(") {
      eat();
      const val = parseAddSub();
      if (val === null || peek()?.t !== "op" || peek().v !== ")") return null;
      eat();
      return val;
    }
    return null;
  }
  const out = parseAddSub();
  if (out === null || pos !== tokens.length || !Number.isFinite(out)) {
    return null;
  }
  if (tokens.length === 1 && tokens[0].t === "num") return null;
  return Number(out.toPrecision(12));
}
function formatNumberResult(num) {
  if (Math.abs(num) < 1e-12) return "0";
  if (Number.isInteger(num) && Math.abs(num) < 1e15) {
    return num.toLocaleString("en-US");
  }
  if (Math.abs(num) >= 1e12 || Math.abs(num) < 1e-5 && num !== 0) {
    return num.toExponential(6);
  }
  return Number(num.toPrecision(10)).toLocaleString("en-US", { maximumFractionDigits: 8 });
}
var UNITS = {
  // Length (base: meter)
  m: { category: "Length", label: "meters", toBase: 1 },
  meter: { category: "Length", label: "meters", toBase: 1 },
  meters: { category: "Length", label: "meters", toBase: 1 },
  km: { category: "Length", label: "kilometers", toBase: 1e3 },
  kilometer: { category: "Length", label: "kilometers", toBase: 1e3 },
  kilometers: { category: "Length", label: "kilometers", toBase: 1e3 },
  cm: { category: "Length", label: "centimeters", toBase: 0.01 },
  mm: { category: "Length", label: "millimeters", toBase: 1e-3 },
  mi: { category: "Length", label: "miles", toBase: 1609.344 },
  mile: { category: "Length", label: "miles", toBase: 1609.344 },
  miles: { category: "Length", label: "miles", toBase: 1609.344 },
  ft: { category: "Length", label: "feet", toBase: 0.3048 },
  foot: { category: "Length", label: "feet", toBase: 0.3048 },
  feet: { category: "Length", label: "feet", toBase: 0.3048 },
  in: { category: "Length", label: "inches", toBase: 0.0254 },
  inch: { category: "Length", label: "inches", toBase: 0.0254 },
  inches: { category: "Length", label: "inches", toBase: 0.0254 },
  yd: { category: "Length", label: "yards", toBase: 0.9144 },
  yard: { category: "Length", label: "yards", toBase: 0.9144 },
  yards: { category: "Length", label: "yards", toBase: 0.9144 },
  // Mass (base: kg)
  kg: { category: "Mass", label: "kilograms", toBase: 1 },
  kilogram: { category: "Mass", label: "kilograms", toBase: 1 },
  kilograms: { category: "Mass", label: "kilograms", toBase: 1 },
  g: { category: "Mass", label: "grams", toBase: 1e-3 },
  gram: { category: "Mass", label: "grams", toBase: 1e-3 },
  grams: { category: "Mass", label: "grams", toBase: 1e-3 },
  mg: { category: "Mass", label: "milligrams", toBase: 1e-6 },
  lb: { category: "Mass", label: "pounds", toBase: 0.45359237 },
  lbs: { category: "Mass", label: "pounds", toBase: 0.45359237 },
  pound: { category: "Mass", label: "pounds", toBase: 0.45359237 },
  pounds: { category: "Mass", label: "pounds", toBase: 0.45359237 },
  oz: { category: "Mass", label: "ounces", toBase: 0.028349523125 },
  ounce: { category: "Mass", label: "ounces", toBase: 0.028349523125 },
  ounces: { category: "Mass", label: "ounces", toBase: 0.028349523125 },
  // Data (base: byte, binary 1024)
  b: { category: "Data", label: "bytes", toBase: 1 },
  byte: { category: "Data", label: "bytes", toBase: 1 },
  bytes: { category: "Data", label: "bytes", toBase: 1 },
  kb: { category: "Data", label: "KB", toBase: 1024 },
  mb: { category: "Data", label: "MB", toBase: 1024 ** 2 },
  gb: { category: "Data", label: "GB", toBase: 1024 ** 3 },
  tb: { category: "Data", label: "TB", toBase: 1024 ** 4 },
  // Time (base: second)
  s: { category: "Time", label: "seconds", toBase: 1 },
  sec: { category: "Time", label: "seconds", toBase: 1 },
  second: { category: "Time", label: "seconds", toBase: 1 },
  seconds: { category: "Time", label: "seconds", toBase: 1 },
  min: { category: "Time", label: "minutes", toBase: 60 },
  minute: { category: "Time", label: "minutes", toBase: 60 },
  minutes: { category: "Time", label: "minutes", toBase: 60 },
  hr: { category: "Time", label: "hours", toBase: 3600 },
  hour: { category: "Time", label: "hours", toBase: 3600 },
  hours: { category: "Time", label: "hours", toBase: 3600 },
  day: { category: "Time", label: "days", toBase: 86400 },
  days: { category: "Time", label: "days", toBase: 86400 },
  // Speed (base: m/s)
  mph: { category: "Speed", label: "mph", toBase: 0.44704 },
  kph: { category: "Speed", label: "km/h", toBase: 1 / 3.6 },
  kmh: { category: "Speed", label: "km/h", toBase: 1 / 3.6 },
  knots: { category: "Speed", label: "knots", toBase: 0.514444 },
  knot: { category: "Speed", label: "knots", toBase: 0.514444 }
};
var TEMP_ALIAS = {
  c: "c",
  celsius: "c",
  centigrade: "c",
  f: "f",
  fahrenheit: "f",
  k: "k",
  kelvin: "k"
};
function tryConvertUnit(raw) {
  const cleaned = raw.trim().toLowerCase().replace(/^convert\s+/i, "").replace(/\?+$/, "");
  const match = /^(-?\d+(?:\.\d+)?)\s*°?\s*([a-z]+)\s+(?:to|in|into)\s+°?\s*([a-z]+)$/.exec(cleaned);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  const fromKey = match[2];
  const toKey = match[3];
  const tFrom = TEMP_ALIAS[fromKey];
  const tTo = TEMP_ALIAS[toKey];
  if (tFrom && tTo) {
    let celsius = value;
    if (tFrom === "f") celsius = (value - 32) * (5 / 9);
    else if (tFrom === "k") celsius = value - 273.15;
    let out2 = celsius;
    if (tTo === "f") out2 = celsius * (9 / 5) + 32;
    else if (tTo === "k") out2 = celsius + 273.15;
    const labels = { c: "\xB0C", f: "\xB0F", k: "K" };
    return {
      kind: "unit",
      inputValue: value,
      fromUnit: labels[tFrom],
      toUnit: labels[tTo],
      outputValue: out2,
      formatted: `${formatNumberResult(out2)} ${labels[tTo]}`,
      category: "Temperature"
    };
  }
  const fromDef = UNITS[fromKey];
  const toDef = UNITS[toKey];
  if (!fromDef || !toDef || fromDef.category !== toDef.category) return null;
  const base = value * fromDef.toBase;
  const out = base / toDef.toBase;
  return {
    kind: "unit",
    inputValue: value,
    fromUnit: fromDef.label,
    toUnit: toDef.label,
    outputValue: out,
    formatted: `${formatNumberResult(out)} ${toDef.label}`,
    category: fromDef.category
  };
}
function detectQueryIntent(rawQuery) {
  const q = rawQuery.trim();
  if (!q) return { kind: "general" };
  const unitCard = tryConvertUnit(q);
  if (unitCard) {
    return { kind: "unit", card: unitCard };
  }
  const mathVal = evaluateMathExpression(q);
  if (mathVal !== null) {
    return {
      kind: "calculator",
      card: {
        kind: "calculator",
        expression: q,
        result: formatNumberResult(mathVal),
        numericValue: mathVal
      }
    };
  }
  const weatherIn = /^(?:current\s+)?(?:weather|forecast|temperature)\s+(?:in|for|at)\s+([a-zA-Z\s,.-]{2,48})\??$/i.exec(q);
  if (weatherIn) {
    return { kind: "weather", location: weatherIn[1].trim() };
  }
  const weatherAfter = /^([a-zA-Z\s,.-]{2,40})\s+(?:weather|forecast)\??$/i.exec(q);
  if (weatherAfter && !/^(the|today|local|current|check|best|live)$/i.test(weatherAfter[1].trim())) {
    return { kind: "weather", location: weatherAfter[1].trim() };
  }
  const defineMatch = /^(?:define|definition\s+of|meaning\s+of|what\s+does)\s+([a-zA-Z-]{2,32})(?:\s+mean)?\??$/i.exec(q);
  if (defineMatch) {
    return { kind: "define", word: defineMatch[1].toLowerCase() };
  }
  return { kind: "general" };
}

// src/server/liveSearch.ts
var UPSTREAM_TIMEOUT_MS = 4500;
var CACHE_TTL_MS = 5 * 60 * 1e3;
var MAX_CACHE_ENTRIES = 150;
var USER_AGENT = "KestrelSearch/2.0 (https://kestrel.local; educational-search-engine)";
var searchCache = /* @__PURE__ */ new Map();
var suggestCache = /* @__PURE__ */ new Map();
var spellCache = /* @__PURE__ */ new Map();
function getCached(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return null;
  }
  return entry.value;
}
function setCached(map, key, value) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, { expiresAt: Date.now() + CACHE_TTL_MS, value });
}
function makeId(prefix, seed2) {
  return `${prefix}-${crypto.createHash("sha1").update(seed2).digest("hex").slice(0, 10)}`;
}
async function fetchText(url, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json,application/xml,text/xml,text/plain;q=0.9,*/*;q=0.1"
      }
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
async function fetchJson(url, timeoutMs = UPSTREAM_TIMEOUT_MS) {
  const txt = await fetchText(url, timeoutMs);
  if (!txt) return null;
  try {
    return JSON.parse(txt);
  } catch {
    return null;
  }
}
function isSafeHttpUrl(url) {
  return typeof url === "string" && /^https?:\/\//i.test(url);
}
async function fetchBingWebResults(query) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss&count=15&setlang=en-US&cc=US&mkt=en-US`;
  const xml = await fetchText(url);
  if (!xml) return [];
  const items = parseRssItems(xml, 15);
  return items.map((item) => ({
    id: makeId("web", item.link),
    url: item.link,
    domain: safeDomainFromUrl(item.link),
    title: item.title,
    snippet: item.description || item.title,
    source: "web",
    sourceLabel: "Web",
    publishedAt: item.pubDate
  }));
}
async function fetchWikipediaData(query) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6&prop=extracts|pageimages|info|description&exintro=1&explaintext=1&exsentences=4&inprop=url&pithumbsize=480&format=json`;
  const data = await fetchJson(url);
  const pagesMap = data?.query?.pages;
  if (!pagesMap) return { results: [], panel: null, related: [] };
  const pages = Object.values(pagesMap).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  const results = pages.filter((p) => isSafeHttpUrl(p.fullurl) && p.title).map((p) => ({
    id: makeId("wiki", p.fullurl),
    url: p.fullurl,
    domain: "en.wikipedia.org",
    title: `${p.title} \u2014 Wikipedia`,
    snippet: (p.extract || p.description || "").replace(/\s+/g, " ").trim().slice(0, 320),
    source: "wikipedia",
    sourceLabel: "Wikipedia",
    thumbnailUrl: isSafeHttpUrl(p.thumbnail?.source) ? p.thumbnail.source : void 0
  }));
  const top = pages[0];
  let panel = null;
  if (top && isSafeHttpUrl(top.fullurl) && top.extract && top.extract.trim().length > 40) {
    panel = {
      title: top.title,
      subtitle: top.description,
      extract: top.extract.replace(/\s+/g, " ").trim().slice(0, 480),
      url: top.fullurl,
      thumbnailUrl: isSafeHttpUrl(top.thumbnail?.source) ? top.thumbnail.source : void 0,
      source: "Wikipedia",
      relatedTopics: pages.slice(1, 6).map((p) => p.title).filter(Boolean)
    };
  }
  return {
    results,
    panel,
    related: pages.slice(1, 6).map((p) => p.title).filter(Boolean)
  };
}
async function fetchNewsResults(query, limit = 16) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchText(url);
  if (!xml) return [];
  const items = parseRssItems(xml, limit);
  return items.map((item) => {
    let cleanTitle = item.title;
    let publisher = item.source;
    if (publisher && cleanTitle.endsWith(` - ${publisher}`)) {
      cleanTitle = cleanTitle.slice(0, -(publisher.length + 3)).trim();
    } else {
      const dashIdx = cleanTitle.lastIndexOf(" - ");
      if (dashIdx > 20) {
        publisher = publisher || cleanTitle.slice(dashIdx + 3).trim();
        cleanTitle = cleanTitle.slice(0, dashIdx).trim();
      }
    }
    const rawDesc = (item.description || "").trim();
    const normTitle = cleanTitle.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const normPub = (publisher || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const normDesc = rawDesc.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const strippedDesc = normPub ? normDesc.replace(normPub, "").trim() : normDesc;
    const isRedundant = !rawDesc || strippedDesc === normTitle || normDesc.startsWith(normTitle) && normDesc.length <= normTitle.length + normPub.length + 16;
    const cleanSnippet = isRedundant ? `Recent coverage published by ${publisher || "news source"}.` : rawDesc;
    return {
      id: makeId("news", item.link),
      url: item.link,
      domain: publisher ? publisher.toLowerCase().replace(/\s+/g, "") : safeDomainFromUrl(item.link),
      title: cleanTitle,
      snippet: cleanSnippet,
      source: "news",
      sourceLabel: publisher || "News",
      publishedAt: item.pubDate,
      meta: { publisher: publisher || void 0 }
    };
  });
}
async function fetchImages(query, limit = 24) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=${limit}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=640&format=json`;
  const data = await fetchJson(url);
  const pagesMap = data?.query?.pages;
  if (!pagesMap) return [];
  const images = [];
  const sorted = Object.values(pagesMap).sort((a, b) => (a.index ?? 99) - (b.index ?? 99));
  for (const page of sorted) {
    const info = page.imageinfo?.[0];
    if (!info) continue;
    const mime = (info.mime || "").toLowerCase();
    if (!mime.startsWith("image/") || mime.includes("svg") || mime.includes("tiff")) continue;
    const thumb = info.thumburl || info.url;
    const full = info.url || info.thumburl;
    const src = info.descriptionurl || full;
    if (!isSafeHttpUrl(thumb) || !isSafeHttpUrl(full) || !isSafeHttpUrl(src)) continue;
    const cleanTitle = page.title.replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ").trim();
    const rawArtist = info.extmetadata?.Artist?.value || "";
    const author = decodeHtmlEntities(rawArtist.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim().slice(0, 60);
    images.push({
      id: makeId("img", full),
      title: cleanTitle || query,
      imageUrl: full,
      thumbnailUrl: thumb,
      sourceUrl: src,
      width: info.width ?? 0,
      height: info.height ?? 0,
      domain: "commons.wikimedia.org",
      author: author || void 0,
      license: info.extmetadata?.LicenseShortName?.value || void 0
    });
  }
  return images;
}
async function fetchGitHubRepos(query, limit = 8) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&per_page=${limit}`;
  const data = await fetchJson(url);
  if (!data?.items) return [];
  return data.items.filter((repo) => isSafeHttpUrl(repo.html_url)).map((repo) => ({
    id: makeId("gh", repo.html_url),
    url: repo.html_url,
    domain: "github.com",
    title: repo.full_name,
    snippet: repo.description || `Open-source repository on GitHub${repo.language ? ` written in ${repo.language}` : ""}.`,
    source: "github",
    sourceLabel: "GitHub",
    publishedAt: repo.updated_at,
    meta: {
      stars: repo.stargazers_count ?? 0,
      language: repo.language || void 0
    }
  }));
}
async function fetchStackOverflow(query, limit = 8) {
  const url = `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance&q=${encodeURIComponent(query)}&site=stackoverflow&pagesize=${limit}`;
  const data = await fetchJson(url);
  if (!data?.items) return [];
  return data.items.filter((q) => isSafeHttpUrl(q.link)).map((q) => ({
    id: makeId("so", q.link),
    url: q.link,
    domain: "stackoverflow.com",
    title: decodeHtmlEntities(q.title),
    snippet: `${q.answer_count} ${q.answer_count === 1 ? "answer" : "answers"} \xB7 ${q.score} votes${q.tags?.length ? ` \xB7 Tagged: ${q.tags.slice(0, 4).join(", ")}` : ""}`,
    source: "stackoverflow",
    sourceLabel: "Stack Overflow",
    publishedAt: q.creation_date ? new Date(q.creation_date * 1e3).toISOString() : void 0,
    meta: {
      score: q.score,
      comments: q.answer_count,
      isAccepted: q.is_answered
    }
  }));
}
async function fetchHackerNews(query, limit = 6) {
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=${limit}&tags=story`;
  const data = await fetchJson(url);
  if (!data?.hits) return [];
  return data.hits.filter((h) => h.title).map((h) => {
    const targetUrl = isSafeHttpUrl(h.url) ? h.url : `https://news.ycombinator.com/item?id=${encodeURIComponent(h.objectID)}`;
    return {
      id: makeId("hn", h.objectID),
      url: targetUrl,
      domain: safeDomainFromUrl(targetUrl),
      title: h.title,
      snippet: `Discussion on Hacker News by ${h.author || "anonymous"} with ${h.points ?? 0} points and ${h.num_comments ?? 0} comments.`,
      source: "hackernews",
      sourceLabel: "Hacker News",
      publishedAt: h.created_at,
      meta: {
        score: h.points ?? 0,
        comments: h.num_comments ?? 0,
        author: h.author
      }
    };
  });
}
async function fetchBooks(query, limit = 15) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=${limit}&fields=key,title,author_name,first_publish_year,edition_count,cover_i,subject`;
  const data = await fetchJson(url);
  if (!data?.docs) return [];
  return data.docs.filter((b) => b.key && b.title).map((b) => {
    const link = `https://openlibrary.org${b.key}`;
    const author = b.author_name?.slice(0, 2).join(", ") || "Unknown author";
    const coverUrl = b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : void 0;
    const subjects = b.subject?.slice(0, 4).join(", ");
    return {
      id: makeId("book", b.key),
      url: link,
      domain: "openlibrary.org",
      title: b.title,
      snippet: `By ${author}${b.first_publish_year ? ` \xB7 First published ${b.first_publish_year}` : ""}${b.edition_count ? ` \xB7 ${b.edition_count} editions` : ""}${subjects ? `. Topics: ${subjects}` : ""}.`,
      source: "book",
      sourceLabel: "Open Library",
      thumbnailUrl: coverUrl,
      meta: {
        author,
        year: b.first_publish_year
      }
    };
  });
}
async function fetchWeather(location) {
  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(location)}&count=1&format=json`;
  const geo = await fetchJson(geoUrl, 3500);
  const place = geo?.results?.[0];
  if (!place) return null;
  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=5`;
  const wx = await fetchJson(forecastUrl, 3500);
  if (!wx?.current || !wx.daily) return null;
  return {
    location: place.name,
    region: place.admin1 || "",
    country: place.country || "",
    timezone: wx.timezone || place.timezone || "UTC",
    tempC: Math.round(wx.current.temperature_2m * 10) / 10,
    humidity: Math.round(wx.current.relative_humidity_2m),
    windKmh: Math.round(wx.current.wind_speed_10m * 10) / 10,
    weatherCode: wx.current.weather_code,
    condition: describeWmoWeatherCode(wx.current.weather_code),
    daily: wx.daily.time.slice(0, 5).map((date, idx) => ({
      date,
      maxC: Math.round(wx.daily.temperature_2m_max[idx]),
      minC: Math.round(wx.daily.temperature_2m_min[idx]),
      weatherCode: wx.daily.weather_code[idx],
      condition: describeWmoWeatherCode(wx.daily.weather_code[idx])
    }))
  };
}
async function fetchDictionary(word) {
  const clean = word.toLowerCase().replace(/[^a-z-]/g, "");
  if (!clean || clean.length < 2) return null;
  const url = `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(clean)}`;
  const data = await fetchJson(url, 3e3);
  const entry = Array.isArray(data) ? data[0] : null;
  if (!entry || !entry.meanings?.length) return null;
  return {
    word: entry.word,
    phonetic: entry.phonetic || entry.phonetics?.find((p) => p.text)?.text,
    meanings: entry.meanings.slice(0, 3).map((m) => ({
      partOfSpeech: m.partOfSpeech,
      definitions: m.definitions.slice(0, 2).map((d) => ({
        definition: d.definition,
        example: d.example
      }))
    }))
  };
}
async function getLiveSuggestions(prefix, engine, limit = 7) {
  const trimmed = prefix.trim().slice(0, 80);
  if (!trimmed) return [];
  const cacheKey = trimmed.toLowerCase();
  const cached = getCached(suggestCache, cacheKey);
  if (cached) return cached.slice(0, limit);
  const localHits = engine.suggest(trimmed, 3);
  const [ddgRes, wikiRes] = await Promise.all([
    fetchJson(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(trimmed)}&type=list`,
      2200
    ),
    fetchJson(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(trimmed)}&limit=4&format=json`,
      2200
    )
  ]);
  const ddgList = Array.isArray(ddgRes?.[1]) ? ddgRes[1] : [];
  const wikiList = Array.isArray(wikiRes?.[1]) ? wikiRes[1] : [];
  const merged = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of [...ddgList, ...wikiList, ...localHits]) {
    if (typeof item !== "string") continue;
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
var CODE_SIGNAL_REGEX = /\b(code|programming|python|javascript|typescript|react|node|rust|golang|java|c\+\+|sql|api|github|error|exception|bug|algorithm|docker|kubernetes|linux|git|css|html|regex|http|database|server|framework|library|sdk|npm|pip|async|compiler|trie|bm25|index)\b/i;
async function fetchLiveSpellSignals(query) {
  const key = query.trim().toLowerCase();
  const cached = getCached(spellCache, key);
  if (cached) return cached;
  const [wikiData, ddgData] = await Promise.all([
    fetchJson(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srinfo=suggestion|totalhits&srlimit=1&format=json`,
      2800
    ),
    fetchJson(
      `https://duckduckgo.com/ac/?q=${encodeURIComponent(query)}&type=list`,
      2200
    )
  ]);
  const info = wikiData?.query?.searchinfo;
  const result = {
    wikiSuggestion: typeof info?.suggestion === "string" ? info.suggestion.trim() : null,
    wikiTotalHits: typeof info?.totalhits === "number" ? info.totalhits : null,
    ddgSuggestions: Array.isArray(ddgData?.[1]) ? ddgData[1].filter((x) => typeof x === "string") : []
  };
  setCached(spellCache, key, result);
  return result;
}
async function runUnifiedSearch(rawQuery, vertical, engine, options = {}) {
  const startedAt = performance.now();
  const query = rawQuery.trim().slice(0, 240);
  const cacheKey = `${vertical}:${options.raw ? "raw" : "auto"}:${query.toLowerCase()}`;
  const hit = getCached(searchCache, cacheKey);
  if (hit) {
    return {
      ...hit,
      executionMs: Number((performance.now() - startedAt).toFixed(2)),
      cached: true
    };
  }
  const intent = detectQueryIntent(query);
  let spellSuggestion = null;
  if (!options._skipSpellCheck && vertical !== "local" && intent.kind !== "calculator" && intent.kind !== "unit" && query.length >= 3 && !query.includes('"')) {
    const checkTarget = intent.kind === "define" ? intent.word : query;
    const localDidYouMean = engine.search(checkTarget, { limit: 1 }).didYouMean;
    const signals = await fetchLiveSpellSignals(checkTarget);
    const decision = chooseSpellCorrection({
      query: checkTarget,
      wikiSuggestion: signals.wikiSuggestion,
      wikiTotalHits: signals.wikiTotalHits,
      ddgSuggestions: signals.ddgSuggestions,
      localSuggestion: localDidYouMean
    });
    if (decision.suggestion) {
      const correctedFull = intent.kind === "define" ? `define ${decision.suggestion}` : decision.suggestion;
      spellSuggestion = correctedFull;
      if (!options.raw && decision.shouldAutoCorrect) {
        const correctedResponse = await runUnifiedSearch(correctedFull, vertical, engine, {
          raw: true,
          _skipSpellCheck: true
        });
        const finalResp = {
          ...correctedResponse,
          originalQuery: query,
          correctedQuery: correctedFull,
          autoCorrected: true,
          didYouMean: null,
          executionMs: Number((performance.now() - startedAt).toFixed(2)),
          cached: false
        };
        setCached(searchCache, cacheKey, finalResp);
        return finalResp;
      }
    }
  }
  const calculatorCard = intent.kind === "calculator" ? intent.card : null;
  const unitCard = intent.kind === "unit" ? intent.card : null;
  let weatherCard = null;
  let dictionaryCard = null;
  let knowledgePanel = null;
  let images = [];
  let relatedQueries = [];
  const sourcesQueried = [];
  let candidates = [];
  let didYouMean = spellSuggestion;
  const weatherPromise = intent.kind === "weather" ? fetchWeather(intent.location) : Promise.resolve(null);
  const dictPromise = intent.kind === "define" ? fetchDictionary(intent.word) : vertical === "all" && /^[a-zA-Z]{4,20}$/.test(query) ? fetchDictionary(query) : Promise.resolve(null);
  if (vertical === "images") {
    sourcesQueried.push("Wikimedia Commons");
    images = await fetchImages(query, 28);
  } else if (vertical === "news") {
    sourcesQueried.push("Google News");
    const newsItems = await fetchNewsResults(query, 20);
    candidates.push(...newsItems);
  } else if (vertical === "code") {
    sourcesQueried.push("GitHub", "Stack Overflow", "Hacker News");
    const [gh, so, hn] = await Promise.all([
      fetchGitHubRepos(query, 10),
      fetchStackOverflow(query, 10),
      fetchHackerNews(query, 6)
    ]);
    candidates.push(...gh, ...so, ...hn);
  } else if (vertical === "books") {
    sourcesQueried.push("Open Library");
    candidates.push(...await fetchBooks(query, 18));
  } else if (vertical === "all") {
    const localSearch = engine.search(query, { limit: 5 });
    if (!didYouMean && localSearch.didYouMean) {
      didYouMean = localSearch.didYouMean;
    }
    const wantsCode = CODE_SIGNAL_REGEX.test(query);
    sourcesQueried.push("Web", "Wikipedia", "News", "Local Index");
    if (wantsCode) sourcesQueried.push("GitHub", "Stack Overflow");
    const wikiQuery = intent.kind === "weather" ? intent.location : query;
    const [bingRes, wikiRes, newsRes, ghRes, soRes, liveAc] = await Promise.all([
      fetchBingWebResults(query),
      fetchWikipediaData(wikiQuery),
      fetchNewsResults(query, 4),
      wantsCode ? fetchGitHubRepos(query, 4) : Promise.resolve([]),
      wantsCode ? fetchStackOverflow(query, 4) : Promise.resolve([]),
      getLiveSuggestions(query, engine, 6)
    ]);
    candidates.push(
      ...bingRes,
      ...intent.kind === "weather" ? [] : wikiRes.results,
      ...newsRes.slice(0, 3),
      ...ghRes,
      ...soRes
    );
    for (const lr of localSearch.results) {
      if (lr.score.bm25Total >= 1.8) {
        candidates.push({
          id: `local-${lr.docId}`,
          url: lr.url,
          domain: lr.domain,
          title: lr.title,
          snippet: lr.snippet.map((s) => s.text).join(""),
          source: "local",
          sourceLabel: "Local Index",
          localDocId: lr.docId,
          meta: {
            pageRank: lr.pageRank,
            inlinks: lr.inlinksCount
          }
        });
      }
    }
    knowledgePanel = wikiRes.panel;
    relatedQueries = Array.from(
      /* @__PURE__ */ new Set([...liveAc, ...wikiRes.related])
    ).filter((r) => r.toLowerCase() !== query.toLowerCase()).slice(0, 6);
  }
  const [wx, dict] = await Promise.all([weatherPromise, dictPromise]);
  weatherCard = wx;
  dictionaryCard = dict;
  const rankedResults = vertical === "images" ? [] : rankUnifiedResults(query, candidates, 28);
  const response = {
    query,
    vertical,
    executionMs: Number((performance.now() - startedAt).toFixed(2)),
    totalResults: vertical === "images" ? images.length : rankedResults.length,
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
    cached: false
  };
  setCached(searchCache, cacheKey, response);
  return response;
}

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var MAX_CORPUS_DOCS = 250;
var MAX_CRAWL_BYTES = 15e5;
var CRAWL_TIMEOUT_MS = 7e3;
var MAX_REDIRECTS = 3;
var DATA_DIR = path.resolve(__dirname, "data");
var CORPUS_FILE = path.resolve(DATA_DIR, "corpus.json");
function ensureConfinedPath(targetPath, baseDir) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase + path.sep);
}
function loadCorpusFromDisk() {
  try {
    if (!ensureConfinedPath(CORPUS_FILE, DATA_DIR)) {
      return SEED_CORPUS;
    }
    if (!fs.existsSync(CORPUS_FILE)) {
      return SEED_CORPUS;
    }
    const raw = fs.readFileSync(CORPUS_FILE, "utf-8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.filter(
        (d) => d && typeof d.id === "string" && typeof d.url === "string" && typeof d.title === "string" && typeof d.body === "string"
      );
    }
  } catch (err) {
    console.warn("Could not read saved corpus, starting with seed corpus:", err.message);
  }
  return SEED_CORPUS;
}
function saveCorpusToDisk(docs) {
  try {
    if (!ensureConfinedPath(CORPUS_FILE, DATA_DIR)) {
      return;
    }
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CORPUS_FILE, JSON.stringify(docs, null, 2), "utf-8");
  } catch (err) {
    console.warn("Failed to persist corpus to disk:", err.message);
  }
}
async function assertUrlResolvesPublicly(rawUrl) {
  const check = validateCrawlUrlFormat(rawUrl);
  if (!check.valid) {
    throw new Error(check.reason);
  }
  const url = check.url;
  const host = url.hostname.startsWith("[") && url.hostname.endsWith("]") ? url.hostname.slice(1, -1) : url.hostname;
  if (/^[\d.]+$/.test(host) || host.includes(":")) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error("Blocked private or loopback IP address.");
    }
    return url;
  }
  let records;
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
async function fetchHtmlSafely(rawUrl) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const safeUrl = await assertUrlResolvesPublicly(currentUrl);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CRAWL_TIMEOUT_MS);
    let response;
    try {
      response = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "KestrelSearchBot/1.0 (+educational-search-engine)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1"
        }
      });
    } catch (err) {
      clearTimeout(timer);
      const message = err instanceof Error && err.name === "AbortError" ? "Request timed out." : "Unable to reach remote server.";
      throw new Error(message);
    }
    clearTimeout(timer);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`Redirect (${response.status}) missing Location header.`);
      }
      if (hop === MAX_REDIRECTS) {
        throw new Error("Too many redirects.");
      }
      const nextUrl = new URL(location, safeUrl.toString()).toString();
      currentUrl = nextUrl;
      continue;
    }
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText || "error"}`);
    }
    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml+xml") && !contentType.includes("text/plain")) {
      throw new Error(`Unsupported content type: ${contentType || "unknown"}`);
    }
    const contentLengthHeader = response.headers.get("content-length");
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_CRAWL_BYTES) {
      throw new Error("Page exceeds maximum crawl size limit (1.5 MB).");
    }
    const reader = response.body?.getReader();
    if (!reader) {
      throw new Error("Empty response body.");
    }
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_CRAWL_BYTES) {
          await reader.cancel();
          throw new Error("Page exceeded 1.5 MB size limit while streaming.");
        }
        chunks.push(value);
      }
    }
    const decoder = new TextDecoder("utf-8", { fatal: false });
    const html = decoder.decode(Buffer.concat(chunks));
    return { finalUrl: normalizeUrl(safeUrl.toString()), html };
  }
  throw new Error("Redirect limit exceeded.");
}
function parseFiniteParam(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return void 0;
  const num = Number(raw);
  return Number.isFinite(num) ? num : void 0;
}
function parseSortMode(raw) {
  if (raw === "pagerank" || raw === "bm25" || raw === "newest" || raw === "relevance") {
    return raw;
  }
  return "relevance";
}
function createIdFromUrl(url) {
  const hash = crypto2.createHash("sha1").update(normalizeUrl(url)).digest("hex").slice(0, 12);
  return `doc-${hash}`;
}
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  const engine = new SearchEngine(loadCorpusFromDisk());
  let crawlInFlight = false;
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, docs: engine.getStats().totalDocs });
  });
  app.get("/api/stats", (_req, res) => {
    res.json(engine.getStats());
  });
  app.get("/api/config", (_req, res) => {
    res.json(engine.getConfig());
  });
  app.post("/api/config", (req, res) => {
    const body = req.body ?? {};
    const partial = {
      k1: typeof body.k1 === "number" ? body.k1 : void 0,
      b: typeof body.b === "number" ? body.b : void 0,
      titleBoost: typeof body.titleBoost === "number" ? body.titleBoost : void 0,
      headingBoost: typeof body.headingBoost === "number" ? body.headingBoost : void 0,
      urlBoost: typeof body.urlBoost === "number" ? body.urlBoost : void 0,
      phraseBoost: typeof body.phraseBoost === "number" ? body.phraseBoost : void 0,
      pageRankWeight: typeof body.pageRankWeight === "number" ? body.pageRankWeight : void 0,
      dampingFactor: typeof body.dampingFactor === "number" ? body.dampingFactor : void 0
    };
    const updated = engine.updateConfig(partial);
    res.json({ config: updated, stats: engine.getStats() });
  });
  app.get("/api/search", (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 300) : "";
    const category = typeof req.query.category === "string" ? req.query.category : null;
    const sort = parseSortMode(req.query.sort);
    const limit = parseFiniteParam(req.query.limit) ?? 50;
    const hasOverride = req.query.k1 !== void 0 || req.query.b !== void 0 || req.query.titleBoost !== void 0 || req.query.headingBoost !== void 0 || req.query.urlBoost !== void 0 || req.query.phraseBoost !== void 0 || req.query.pageRankWeight !== void 0;
    const configOverride = hasOverride ? {
      k1: parseFiniteParam(req.query.k1),
      b: parseFiniteParam(req.query.b),
      titleBoost: parseFiniteParam(req.query.titleBoost),
      headingBoost: parseFiniteParam(req.query.headingBoost),
      urlBoost: parseFiniteParam(req.query.urlBoost),
      phraseBoost: parseFiniteParam(req.query.phraseBoost),
      pageRankWeight: parseFiniteParam(req.query.pageRankWeight)
    } : void 0;
    if (configOverride) {
      for (const k of Object.keys(configOverride)) {
        if (configOverride[k] === void 0) {
          delete configOverride[k];
        }
      }
    }
    const result = engine.search(q, { category, sort, configOverride, limit });
    res.json(result);
  });
  app.get("/api/web-search", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 240) : "";
    const rawVertical = typeof req.query.vertical === "string" ? req.query.vertical.toLowerCase() : "all";
    const vertical = rawVertical === "images" || rawVertical === "news" || rawVertical === "code" || rawVertical === "books" || rawVertical === "local" ? rawVertical : "all";
    if (!q) {
      res.status(400).json({ error: "Search query is required." });
      return;
    }
    try {
      const raw = req.query.raw === "1";
      const payload = await runUnifiedSearch(q, vertical, engine, { raw });
      res.json(payload);
    } catch {
      res.status(502).json({ error: "Unable to fetch live search results right now." });
    }
  });
  app.get("/api/suggest", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.slice(0, 80) : "";
    const mode = req.query.mode === "local" ? "local" : "live";
    const limit = Math.min(10, Math.max(1, parseFiniteParam(req.query.limit) ?? 7));
    if (mode === "local") {
      res.json({ query: q, suggestions: engine.suggest(q, limit) });
      return;
    }
    const suggestions = await getLiveSuggestions(q, engine, limit);
    res.json({ query: q, suggestions });
  });
  app.get("/api/index/terms", (req, res) => {
    const filter = typeof req.query.filter === "string" ? req.query.filter.slice(0, 80) : "";
    const limit = Math.min(120, Math.max(10, parseFiniteParam(req.query.limit) ?? 60));
    res.json(engine.getTerms(filter, limit));
  });
  app.get("/api/index/postings", (req, res) => {
    const term = typeof req.query.term === "string" ? req.query.term.slice(0, 80) : "";
    if (!term.trim()) {
      res.status(400).json({ error: "Term parameter is required." });
      return;
    }
    const entry = engine.getPostingList(term);
    if (!entry) {
      res.status(404).json({ error: `No indexed postings found for "${term}".` });
      return;
    }
    res.json(entry);
  });
  app.get("/api/index/tokenize", (req, res) => {
    const text = typeof req.query.text === "string" ? req.query.text.slice(0, 1e3) : "";
    res.json({ text, tokens: traceTokens(text) });
  });
  app.get("/api/documents", (_req, res) => {
    res.json({ documents: engine.getDocumentSummaries(), stats: engine.getStats() });
  });
  app.get("/api/documents/:id", (req, res) => {
    const doc = engine.getDocumentDetail(req.params.id);
    if (!doc) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    res.json(doc);
  });
  app.post("/api/documents", (req, res) => {
    const body = req.body ?? {};
    const title = typeof body.title === "string" ? body.title.trim().slice(0, 180) : "";
    const rawUrl = typeof body.url === "string" ? body.url.trim().slice(0, 400) : "";
    const content = typeof body.body === "string" ? body.body.trim().slice(0, 5e4) : "";
    const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 48) : "Custom";
    const rawHeadings = Array.isArray(body.headings) ? body.headings.filter((h) => typeof h === "string").map((h) => h.trim()).filter(Boolean).slice(0, 16) : [];
    const rawOutlinks = Array.isArray(body.outlinks) ? body.outlinks.filter((l) => typeof l === "string").map((l) => l.trim()).filter((l) => /^https?:\/\//i.test(l)).map((l) => normalizeUrl(l)).slice(0, 30) : [];
    if (!title || title.length < 2) {
      res.status(400).json({ error: "Please provide a document title (at least 2 characters)." });
      return;
    }
    if (!content || content.length < 20) {
      res.status(400).json({ error: "Please provide document content (at least 20 characters)." });
      return;
    }
    let finalUrl = rawUrl;
    if (!finalUrl) {
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "note";
      finalUrl = `https://custom.local/${slug}-${Date.now().toString(36)}`;
    } else {
      try {
        const parsed = new URL(finalUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          res.status(400).json({ error: "Document URL must start with http:// or https://." });
          return;
        }
        finalUrl = normalizeUrl(parsed.toString());
      } catch {
        res.status(400).json({ error: "Document URL is not valid." });
        return;
      }
    }
    if (engine.getStats().totalDocs >= MAX_CORPUS_DOCS) {
      res.status(400).json({ error: `Index capacity reached (${MAX_CORPUS_DOCS} documents). Delete a document first.` });
      return;
    }
    const doc = {
      id: createIdFromUrl(finalUrl),
      url: finalUrl,
      domain: safeDomainFromUrl(finalUrl),
      title,
      headings: rawHeadings,
      body: content,
      summary: content.slice(0, 220),
      category,
      outlinks: rawOutlinks,
      source: "custom",
      indexedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    const outcome = engine.upsertDocument(doc);
    saveCorpusToDisk(engine.getAllDocuments());
    res.status(201).json({
      status: outcome.status,
      document: engine.getDocumentDetail(outcome.doc.id),
      stats: engine.getStats()
    });
  });
  app.delete("/api/documents/:id", (req, res) => {
    const deleted = engine.deleteDocument(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    saveCorpusToDisk(engine.getAllDocuments());
    res.json({ deleted: true, id: req.params.id, stats: engine.getStats() });
  });
  app.post("/api/crawl", async (req, res) => {
    if (crawlInFlight) {
      res.status(429).json({ error: "Another crawl is currently running. Please wait a moment." });
      return;
    }
    const body = req.body ?? {};
    const seedInput = typeof body.url === "string" ? body.url.trim() : "";
    const maxPages = Math.min(10, Math.max(1, Math.floor(Number(body.maxPages) || 3)));
    const maxDepth = Math.min(2, Math.max(0, Math.floor(Number(body.maxDepth) || 1)));
    const sameDomainOnly = body.sameDomainOnly !== false;
    const category = typeof body.category === "string" && body.category.trim() ? body.category.trim().slice(0, 48) : "Web Crawl";
    const formatCheck = validateCrawlUrlFormat(seedInput);
    if (!formatCheck.valid) {
      res.status(400).json({ error: formatCheck.reason });
      return;
    }
    crawlInFlight = true;
    const startedAt = performance.now();
    const outcomes = [];
    let pagesIndexed = 0;
    let pagesUpdated = 0;
    try {
      const normalizedSeed = normalizeUrl(formatCheck.url.toString());
      const seedDomain = safeDomainFromUrl(normalizedSeed);
      const visited = /* @__PURE__ */ new Set();
      const queue = [{ url: normalizedSeed, depth: 0 }];
      while (queue.length > 0 && outcomes.length < maxPages) {
        if (engine.getStats().totalDocs >= MAX_CORPUS_DOCS) {
          outcomes.push({
            url: queue[0].url,
            status: "skipped",
            message: `Index limit (${MAX_CORPUS_DOCS} documents) reached.`
          });
          break;
        }
        const item = queue.shift();
        const canonical = normalizeUrl(item.url);
        if (visited.has(canonical)) continue;
        visited.add(canonical);
        try {
          const { finalUrl, html } = await fetchHtmlSafely(canonical);
          const parsedPage = parseHtmlDocument(html, finalUrl);
          if (!parsedPage.body || parsedPage.body.length < 30) {
            outcomes.push({
              url: finalUrl,
              status: "skipped",
              title: parsedPage.title,
              message: "Page contained too little readable text."
            });
            continue;
          }
          const wordCount = parsedPage.body.split(/\s+/).filter(Boolean).length;
          const doc = {
            id: createIdFromUrl(finalUrl),
            url: finalUrl,
            domain: safeDomainFromUrl(finalUrl),
            title: parsedPage.title,
            headings: parsedPage.headings,
            body: parsedPage.body,
            summary: parsedPage.summary,
            category,
            outlinks: parsedPage.links,
            source: "crawled",
            indexedAt: (/* @__PURE__ */ new Date()).toISOString()
          };
          const result = engine.upsertDocument(doc);
          if (result.status === "indexed") pagesIndexed += 1;
          else pagesUpdated += 1;
          outcomes.push({
            url: finalUrl,
            status: result.status,
            title: parsedPage.title,
            wordCount,
            linksFound: parsedPage.links.length
          });
          if (item.depth < maxDepth) {
            for (const link of parsedPage.links) {
              if (visited.has(link)) continue;
              if (sameDomainOnly && safeDomainFromUrl(link) !== seedDomain) continue;
              queue.push({ url: link, depth: item.depth + 1 });
              if (queue.length > 60) break;
            }
          }
          if (queue.length > 0 && outcomes.length < maxPages) {
            await new Promise((resolve) => setTimeout(resolve, 180));
          }
        } catch (err) {
          outcomes.push({
            url: canonical,
            status: "error",
            message: err instanceof Error ? err.message : "Failed to fetch page."
          });
        }
      }
      if (pagesIndexed > 0 || pagesUpdated > 0) {
        saveCorpusToDisk(engine.getAllDocuments());
      }
      const payload = {
        seedUrl: normalizedSeed,
        pagesAttempted: outcomes.length,
        pagesIndexed,
        pagesUpdated,
        durationMs: Math.round(performance.now() - startedAt),
        outcomes,
        stats: engine.getStats()
      };
      res.json(payload);
    } finally {
      crawlInFlight = false;
    }
  });
  app.get("/api/graph", (_req, res) => {
    res.json(engine.getLinkGraph());
  });
  app.post("/api/reset", (_req, res) => {
    engine.replaceCorpus(SEED_CORPUS);
    saveCorpusToDisk(engine.getAllDocuments());
    res.json({ reset: true, stats: engine.getStats(), config: engine.getConfig() });
  });
  app.use("/api/*", (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });
  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "..", "dist");
    const localDistDir = path.resolve(__dirname, "dist");
    const resolvedDist = fs.existsSync(localDistDir) ? localDistDir : distDir;
    app.use(express.static(resolvedDist));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(resolvedDist, "index.html"));
    });
  }
  const port = Number(process.env.PORT) || 3e3;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Kestrel Search server listening on http://localhost:${port}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
