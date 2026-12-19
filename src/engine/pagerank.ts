import { normalizeUrl } from './tokenizer';
import type { PageRankIteration, PageRankResult, SearchDocument } from './types';

export interface ComputePageRankOptions {
  dampingFactor?: number;
  maxIterations?: number;
  tolerance?: number;
}

/**
 * Computes iterative PageRank over the directed link graph between indexed documents.
 * Uses dangling node mass redistribution so rank probabilities always sum to ~1.0.
 */
export function computePageRank(
  documents: SearchDocument[],
  options: ComputePageRankOptions = {}
): PageRankResult {
  const dampingFactor = Math.min(0.99, Math.max(0.1, options.dampingFactor ?? 0.85));
  const maxIterations = options.maxIterations ?? 60;
  const tolerance = options.tolerance ?? 1e-6;

  const n = documents.length;
  const scores = new Map<string, number>();
  const inlinks = new Map<string, string[]>();
  const outlinks = new Map<string, string[]>();
  const iterations: PageRankIteration[] = [];

  if (n === 0) {
    return { scores, iterations, converged: true, dampingFactor, inlinks, outlinks };
  }

  // Map normalized URL -> docId for link resolution
  const urlToDocId = new Map<string, string>();
  for (const doc of documents) {
    urlToDocId.set(normalizeUrl(doc.url), doc.id);
    inlinks.set(doc.id, []);
    outlinks.set(doc.id, []);
    scores.set(doc.id, 1 / n);
  }

  // Build deduplicated directed adjacency lists (no self-loops)
  for (const doc of documents) {
    const targets = new Set<string>();
    for (const rawLink of doc.outlinks) {
      const targetId = urlToDocId.get(normalizeUrl(rawLink));
      if (targetId && targetId !== doc.id) {
        targets.add(targetId);
      }
    }
    const targetList = Array.from(targets);
    outlinks.set(doc.id, targetList);
    for (const targetId of targetList) {
      inlinks.get(targetId)!.push(doc.id);
    }
  }

  let converged = false;
  const baseRank = (1 - dampingFactor) / n;

  for (let iter = 1; iter <= maxIterations; iter++) {
    let danglingMass = 0;
    for (const doc of documents) {
      const outs = outlinks.get(doc.id)!;
      if (outs.length === 0) {
        danglingMass += scores.get(doc.id)!;
      }
    }

    const danglingShare = (dampingFactor * danglingMass) / n;
    const nextScores = new Map<string, number>();
    let delta = 0;

    for (const doc of documents) {
      let incomingSum = 0;
      const ins = inlinks.get(doc.id)!;
      for (const srcId of ins) {
        const srcOutCount = outlinks.get(srcId)!.length;
        if (srcOutCount > 0) {
          incomingSum += scores.get(srcId)! / srcOutCount;
        }
      }
      const nextScore = baseRank + danglingShare + dampingFactor * incomingSum;
      nextScores.set(doc.id, nextScore);
      delta += Math.abs(nextScore - scores.get(doc.id)!);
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
