import { traceTokens } from './tokenizer';
import type { SnippetSegment } from './types';

/**
 * Generates a query-biased extractive snippet as safe structured segments
 * so UI components never render untrusted raw HTML strings.
 */
export function buildSnippet(
  body: string,
  summary: string,
  queryStems: string[],
  maxLength = 210
): SnippetSegment[] {
  const source = body.trim() || summary.trim();
  if (!source) {
    return [{ text: '', highlighted: false }];
  }

  const stemSet = new Set(queryStems.filter(Boolean));
  if (stemSet.size === 0) {
    const truncated = source.length > maxLength
      ? source.slice(0, maxLength).replace(/\s+\S*$/, '') + '…'
      : source;
    return [{ text: truncated, highlighted: false }];
  }

  const tokens = traceTokens(source);
  const matchingIndices: { start: number; end: number; stem: string }[] = [];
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
    // Score sliding windows anchored on each matching term to maximize unique hits
    let bestScore = -1;
    let bestAnchor = matchingIndices[0].start;

    for (const anchor of matchingIndices) {
      const candidateStart = Math.max(0, anchor.start - 55);
      const candidateEnd = Math.min(source.length, candidateStart + maxLength);
      const uniqueHits = new Set<string>();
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
      const nextSpace = source.indexOf(' ', windowStart);
      if (nextSpace !== -1 && nextSpace < windowStart + 25) {
        windowStart = nextSpace + 1;
      }
    }
    windowEnd = Math.min(source.length, windowStart + maxLength);
    if (windowEnd < source.length) {
      const lastSpace = source.lastIndexOf(' ', windowEnd);
      if (lastSpace > windowStart + maxLength * 0.6) {
        windowEnd = lastSpace;
      }
    }
  }

  const excerpt = source.slice(windowStart, windowEnd).trim();
  const prefix = windowStart > 0 ? '…' : '';
  const suffix = windowEnd < source.length ? '…' : '';

  const excerptTokens = traceTokens(excerpt);
  const segments: SnippetSegment[] = [];
  let cursor = 0;

  if (prefix) {
    segments.push({ text: prefix, highlighted: false });
  }

  for (const t of excerptTokens) {
    const isHit = (!t.isStopword && stemSet.has(t.stem)) || stemSet.has(t.normalized);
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
