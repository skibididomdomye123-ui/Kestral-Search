import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseSpellCorrection,
  isSpaceSplitOnly,
  parseRssItems,
  rankUnifiedResults,
} from './metaParser';
import { detectQueryIntent, evaluateMathExpression, tryConvertUnit } from './smartAnswers';

test('safe recursive-descent math calculator evaluates complex expressions accurately', () => {
  assert.equal(evaluateMathExpression('2 + 3 * 4'), 14);
  assert.equal(evaluateMathExpression('(2 + 3) * 4'), 20);
  assert.equal(evaluateMathExpression('sqrt(144) + 5^2'), 37);
  assert.equal(evaluateMathExpression('18% of 240'), 43.2);
  assert.equal(evaluateMathExpression('what is 100 / 4 - 5?'), 20);
  assert.equal(evaluateMathExpression('2024'), null);
  assert.equal(evaluateMathExpression('minecraft crafting'), null);
  assert.equal(evaluateMathExpression('1 / 0'), null);
});

test('unit converter handles temperature, length, mass, data, and time', () => {
  const km = tryConvertUnit('10 km to miles');
  assert.ok(km);
  assert.ok(Math.abs(km.outputValue - 6.21371) < 0.001);

  const temp = tryConvertUnit('100 c to f');
  assert.ok(temp);
  assert.equal(temp.outputValue, 212);

  const data = tryConvertUnit('2 gb to mb');
  assert.ok(data);
  assert.equal(data.outputValue, 2048);

  assert.equal(tryConvertUnit('10 apples to oranges'), null);
});

test('intent detector classifies weather, define, math, unit, and general queries', () => {
  assert.deepEqual(detectQueryIntent('weather in Tokyo'), { kind: 'weather', location: 'Tokyo' });
  assert.deepEqual(detectQueryIntent('paris forecast'), { kind: 'weather', location: 'paris' });
  assert.deepEqual(detectQueryIntent('define ephemeral'), { kind: 'define', word: 'ephemeral' });
  assert.equal(detectQueryIntent('5 * 8').kind, 'calculator');
  assert.equal(detectQueryIntent('50 miles to km').kind, 'unit');
  assert.equal(detectQueryIntent('latest nasa moon mission').kind, 'general');
});

test('RSS XML parser extracts clean items and rejects unsafe schemes', () => {
  const xml = `
    <rss version="2.0"><channel>
      <item>
        <title><![CDATA[Hello &amp; World <b>News</b>]]></title>
        <link>https://example.org/story-1</link>
        <description>Breaking &lt;script&gt; update about space.</description>
        <pubDate>Fri, 18 Dec 2026 12:00:00 GMT</pubDate>
        <source>Example Daily</source>
      </item>
      <item>
        <title>Google News Escaped Story - Example Press</title>
        <link>https://play.google.com/store/apps/details?id=com.mojang.minecraftpe&amp;hl=en-US</link>
        <description>&lt;a href="https://news.google.com/rss/articles/abc" target="_blank"&gt;Google News Escaped Story&lt;/a&gt;&nbsp;&lt;font color="#6f6f6f"&gt;Example Press&lt;/font&gt;</description>
        <source>Example Press</source>
      </item>
      <item>
        <title>Bad Item</title>
        <link>javascript:alert(1)</link>
        <description>Should be skipped</description>
      </item>
    </channel></rss>
  `;
  const items = parseRssItems(xml, 10);
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'Hello & World News');
  assert.equal(items[0].link, 'https://example.org/story-1');
  assert.equal(items[0].source, 'Example Daily');
  assert.equal(items[0].description, 'Breaking update about space.');
  assert.equal(items[1].link, 'https://play.google.com/store/apps/details?id=com.mojang.minecraftpe&hl=en-US');
  assert.equal(items[1].description, 'Google News Escaped Story Example Press');
  assert.equal(items[1].description.includes('<a '), false);
});

test('rankUnifiedResults deduplicates URLs and boosts cross-source consensus', () => {
  const ranked = rankUnifiedResults('minecraft crafting', [
    {
      id: '1',
      url: 'https://www.minecraft.net/guide',
      domain: 'minecraft.net',
      title: 'Minecraft Crafting Guide',
      snippet: 'Learn every Minecraft crafting recipe step by step.',
      source: 'web',
      sourceLabel: 'Web',
    },
    {
      id: '2',
      url: 'https://www.minecraft.net/guide/',
      domain: 'minecraft.net',
      title: 'Minecraft Crafting Guide',
      snippet: 'Complete official Minecraft crafting guide with recipes.',
      source: 'wikipedia',
      sourceLabel: 'Wikipedia',
    },
    {
      id: '3',
      url: 'https://other.org/page',
      domain: 'other.org',
      title: 'Random Page',
      snippet: 'Unrelated gaming blog post.',
      source: 'web',
      sourceLabel: 'Web',
    },
  ]);

  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].domain, 'minecraft.net');
  assert.ok(ranked[0].ranking.consensusBoost > 0);
  assert.ok(ranked[0].ranking.totalScore > ranked[1].ranking.totalScore);
});

test('chooseSpellCorrection auto-corrects typos and protects valid queries', () => {
  assert.equal(isSpaceSplitOnly('minecraft', 'mine craft'), true);
  assert.equal(isSpaceSplitOnly('pagerankk', 'pagerank'), false);

  // Obvious typos with low Wikipedia hits auto-correct
  assert.deepEqual(
    chooseSpellCorrection({
      query: 'pagerankk',
      wikiSuggestion: 'pagerank',
      wikiTotalHits: 0,
      ddgSuggestions: ['pagerank'],
      localSuggestion: 'pagerank',
    }),
    { suggestion: 'pagerank', shouldAutoCorrect: true }
  );

  assert.deepEqual(
    chooseSpellCorrection({
      query: 'jams webb telescope',
      wikiSuggestion: 'james webb telescope',
      wikiTotalHits: 68,
      ddgSuggestions: ['james webb telescope'],
      localSuggestion: null,
    }),
    { suggestion: 'james webb telescope', shouldAutoCorrect: true }
  );

  assert.deepEqual(
    chooseSpellCorrection({
      query: 'weathr in tokyo',
      wikiSuggestion: 'weather in tokyo',
      wikiTotalHits: 0,
      ddgSuggestions: ['weather in tokyo'],
      localSuggestion: null,
    }),
    { suggestion: 'weather in tokyo', shouldAutoCorrect: true }
  );

  // Well-known valid queries are never rewritten even if Wikipedia emits a split suggestion
  assert.deepEqual(
    chooseSpellCorrection({
      query: 'minecraft',
      wikiSuggestion: 'mine craft',
      wikiTotalHits: 2281,
      ddgSuggestions: ['minecraft download'],
      localSuggestion: null,
    }),
    { suggestion: null, shouldAutoCorrect: false }
  );

  assert.deepEqual(
    chooseSpellCorrection({
      query: 'space exploration',
      wikiSuggestion: 'space exploreation',
      wikiTotalHits: 26198,
      ddgSuggestions: ['space exploration'],
      localSuggestion: null,
    }),
    { suggestion: null, shouldAutoCorrect: false }
  );

  // Fallback to local Damerau-Levenshtein or DDG fuzzy match when Wikipedia is unreachable
  assert.deepEqual(
    chooseSpellCorrection({
      query: 'pagerankk',
      wikiSuggestion: null,
      wikiTotalHits: null,
      ddgSuggestions: [],
      localSuggestion: 'pagerank',
    }),
    { suggestion: 'pagerank', shouldAutoCorrect: true }
  );

  assert.deepEqual(
    chooseSpellCorrection({
      query: 'mniecraft',
      wikiSuggestion: null,
      wikiTotalHits: 0,
      ddgSuggestions: ['minecraft', 'minecraft education'],
      localSuggestion: null,
    }),
    { suggestion: 'minecraft', shouldAutoCorrect: true }
  );
});
