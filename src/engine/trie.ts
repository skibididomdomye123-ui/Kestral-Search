interface TrieNode {
  children: Map<string, TrieNode>;
  isEnd: boolean;
  frequency: number;
}

/**
 * Prefix Trie storing indexed raw word forms and query bigrams
 * for sub-millisecond autocomplete suggestions.
 */
export class PrefixTrie {
  private root: TrieNode = { children: new Map(), isEnd: false, frequency: 0 };

  insert(word: string, weight = 1): void {
    const normalized = word.toLowerCase().trim();
    if (normalized.length < 2) return;
    let node = this.root;
    for (const ch of normalized) {
      let next = node.children.get(ch);
      if (!next) {
        next = { children: new Map(), isEnd: false, frequency: 0 };
        node.children.set(ch, next);
      }
      node = next;
    }
    node.isEnd = true;
    node.frequency += weight;
  }

  suggest(prefix: string, limit = 6): string[] {
    const normalized = prefix.toLowerCase().trim();
    if (!normalized) return [];

    let node: TrieNode | undefined = this.root;
    for (const ch of normalized) {
      node = node.children.get(ch);
      if (!node) return [];
    }

    const matches: { word: string; frequency: number }[] = [];
    const stack: { node: TrieNode; word: string }[] = [{ node, word: normalized }];

    while (stack.length > 0) {
      const current = stack.pop()!;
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
}

/**
 * Iterative Damerau-Levenshtein distance for spell checking ("Did you mean?").
 */
export function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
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

export function findSpellingCorrection(
  rawWord: string,
  vocabulary: Map<string, number>
): string | null {
  const word = rawWord.toLowerCase().trim();
  if (word.length < 3 || /\d/.test(word)) return null;
  if (vocabulary.has(word)) return null;

  const maxDist = word.length <= 4 ? 1 : 2;
  let bestCandidate: string | null = null;
  let bestDist = maxDist + 1;
  let bestFreq = -1;

  for (const [candidate, freq] of vocabulary.entries()) {
    if (Math.abs(candidate.length - word.length) > maxDist) continue;
    const dist = editDistance(word, candidate);
    if (dist === 0) return null;
    if (dist < bestDist || (dist === bestDist && freq > bestFreq)) {
      bestDist = dist;
      bestFreq = freq;
      bestCandidate = candidate;
    }
  }

  return bestCandidate;
}
