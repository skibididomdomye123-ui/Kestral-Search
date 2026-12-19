import type { SearchDocument } from './types';

const SEED_TIME = '2026-11-15T10:00:00.000Z';

function seed(
  id: string,
  url: string,
  domain: string,
  title: string,
  category: string,
  headings: string[],
  body: string,
  outlinks: string[]
): SearchDocument {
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
    source: 'seed',
    indexedAt: SEED_TIME,
  };
}

export const SEED_CORPUS: SearchDocument[] = [
  seed(
    'doc-inverted-index',
    'https://wiki-ir.org/inverted-index',
    'wiki-ir.org',
    'Inverted Index Architecture and Posting Lists',
    'Search & IR',
    ['Dictionary and Postings', 'Positional Indexes for Phrase Search', 'Compression with Gap Encoding'],
    'An inverted index is the core data structure behind every full-text search engine. Instead of scanning every document linearly, it maps each normalized term to a posting list of document identifiers containing that term, along with term frequency and token positions. Positional inverted indexes enable exact phrase queries like "inverted index" and proximity operators by checking adjacent offsets in memory. Production search engines sort posting lists by document ID so consecutive gaps stay small and compress well using variable-byte encoding or Elias delta codes. During query evaluation, intersecting sorted posting lists with skip pointers lets a search engine answer boolean AND queries in sub-millisecond latency.',
    [
      'https://wiki-ir.org/bm25-ranking',
      'https://wiki-ir.org/tokenization-stemming',
      'https://wiki-ir.org/query-parsing',
      'https://algo-press.edu/tries-prefix-trees',
      'https://systems.dev/lsm-trees',
    ]
  ),
  seed(
    'doc-bm25',
    'https://wiki-ir.org/bm25-ranking',
    'wiki-ir.org',
    'Okapi BM25 Probabilistic Ranking Function',
    'Search & IR',
    ['Term Frequency Saturation', 'Document Length Normalization', 'Tuning k1 and b Parameters'],
    'Okapi BM25 is the gold-standard lexical ranking function in modern information retrieval. It scores each document for a query using inverse document frequency (IDF) weighted by saturated term frequency and document length normalization. Unlike raw TF-IDF, where repeating a word ten times inflates relevance tenfold, BM25 applies a hyperbolic saturation curve controlled by k1 (typically 1.2 to 2.0). The parameter b (typically 0.75) controls how strongly long documents are penalized relative to the average document length across the corpus. Combining BM25 with field boosts for titles and headings and authority signals such as PageRank yields robust relevance across heterogeneous web pages.',
    [
      'https://wiki-ir.org/inverted-index',
      'https://wiki-ir.org/pagerank-algorithm',
      'https://wiki-ir.org/tfidf-foundations',
      'https://mathlib.org/probability-distributions',
    ]
  ),
  seed(
    'doc-pagerank',
    'https://wiki-ir.org/pagerank-algorithm',
    'wiki-ir.org',
    'PageRank: Link Graph Authority via Power Iteration',
    'Search & IR',
    ['Random Surfer Model', 'Damping Factor and Dangling Nodes', 'Convergence Criteria'],
    'PageRank measures the relative authority of pages inside a directed web link graph. Originally introduced by Larry Page and Sergey Brin, it models a random surfer who follows outgoing hyperlinks with probability d (usually 0.85) and teleports uniformly to any page with probability 1 minus d. Computing PageRank uses power iteration: each node starts with equal rank 1/N and repeatedly receives weighted shares from incoming links divided by each source node out-degree. Dangling nodes without outgoing links redistribute their rank mass evenly across the graph so total probability stays conserved at 1.0 until the L1 delta drops below tolerance.',
    [
      'https://wiki-ir.org/bm25-ranking',
      'https://wiki-ir.org/web-crawling-frontier',
      'https://mathlib.org/markov-chains',
      'https://algo-press.edu/graph-traversal-bfs-dfs',
    ]
  ),
  seed(
    'doc-tokenization',
    'https://wiki-ir.org/tokenization-stemming',
    'wiki-ir.org',
    'Tokenization, Stopword Filtering, and Porter Stemming',
    'Search & IR',
    ['Lexical Normalization', 'How the Porter Stemmer Works', 'Preserving Phrase Positions'],
    'Before a document enters an inverted index, a tokenizer splits raw text into discrete word tokens while tracking character offsets for snippet highlighting. Normalization lowercases text, strips possessive suffixes, and optionally removes high-frequency stopwords such as the, and, or of that carry little discriminating power. Stemming reduces inflected variants like searching, searched, and searches to the shared root search so queries match regardless of tense or plurality. Martin Porter 1980 five-step suffix stripping algorithm remains a fast, deterministic, rule-based stemmer for English search pipelines without needing statistical training data.',
    [
      'https://wiki-ir.org/inverted-index',
      'https://wiki-ir.org/query-parsing',
      'https://wiki-ir.org/snippet-generation',
      'https://algo-press.edu/edit-distance-spellcheck',
    ]
  ),
  seed(
    'doc-query-parser',
    'https://wiki-ir.org/query-parsing',
    'wiki-ir.org',
    'Building a Boolean and Phrase Query Parser',
    'Search & IR',
    ['Lexing Operators and Quotes', 'Recursive Descent AST', 'Field Filters like site: and title:'],
    'A search engine query parser transforms raw user text into an abstract syntax tree (AST) for deterministic evaluation. Recursive descent parsers cleanly handle operator precedence: parenthesized expressions bind tightest, followed by unary NOT and minus exclusions, implicit or explicit AND conjunctions, and OR disjunctions. Quoted strings bypass stopword removal so exact phrase queries retain words like "out of memory". Field qualifiers such as site:systems.dev, title:cache, and category:databases scope matching to specific inverted index zones or metadata filters while keeping invalid input graceful with clear syntax warnings.',
    [
      'https://wiki-ir.org/inverted-index',
      'https://wiki-ir.org/tokenization-stemming',
      'https://cs-notes.org/compilers-recursive-descent',
    ]
  ),
  seed(
    'doc-tfidf',
    'https://wiki-ir.org/tfidf-foundations',
    'wiki-ir.org',
    'TF-IDF Term Weighting in Vector Space Models',
    'Search & IR',
    ['Term Frequency', 'Inverse Document Frequency', 'Cosine Similarity'],
    'Term Frequency–Inverse Document Frequency (TF-IDF) underpins classic vector space information retrieval. A term appearing frequently inside one document scores higher locally, while a term appearing in nearly every document across the corpus receives a low IDF weight. Documents and queries become sparse vectors, and cosine similarity measures the angle between them to ignore document length differences. Although BM25 improved on TF-IDF with saturation and explicit length normalization, TF-IDF remains fundamental for keyword extraction, document clustering, duplicate detection, and fast baseline search engines.',
    [
      'https://wiki-ir.org/bm25-ranking',
      'https://wiki-ir.org/inverted-index',
      'https://mathlib.org/linear-algebra-vectors',
    ]
  ),
  seed(
    'doc-crawler',
    'https://wiki-ir.org/web-crawling-frontier',
    'wiki-ir.org',
    'Designing a Polite Web Crawler and URL Frontier',
    'Search & IR',
    ['BFS Frontier Queue', 'Politeness and SSRF Guards', 'Canonical URL Deduplication'],
    'A web crawler discovers documents by fetching seed URLs, parsing HTML markup for readable content and hyperlinks, and pushing unseen links into a crawl frontier queue. Breadth-first traversal ensures broad domain coverage before descending deep into one site. Well-behaved crawlers enforce per-host politeness delays, honor content-type checks, cap response sizes, and canonicalize URLs by stripping fragments and trailing slashes to avoid duplicate indexing. Server-side crawlers exposed to user input must also validate schemes, resolve DNS records, and block private, loopback, and cloud metadata IP ranges across every redirect hop.',
    [
      'https://wiki-ir.org/pagerank-algorithm',
      'https://net-guide.io/http-fundamentals',
      'https://net-guide.io/dns-resolution',
      'https://webdocs.dev/html-parsing-sanitization',
    ]
  ),
  seed(
    'doc-snippet',
    'https://wiki-ir.org/snippet-generation',
    'wiki-ir.org',
    'Query-Biased Extractive Snippet Generation',
    'Search & IR',
    ['Passage Window Scoring', 'Safe Term Highlighting', 'Handling Missing Body Text'],
    'Good search results show why a page matched before the user clicks. Extractive snippet generation slides a fixed-width character window across document body text anchored on query term occurrences, rewarding windows that cover the greatest number of unique matched stems. After selecting the best passage aligned to word boundaries, the engine emits structured text segments marking matched tokens for highlighting. Emitting structured segments instead of raw HTML strings prevents cross-site scripting vulnerabilities when displaying crawled third-party web pages inside a browser search interface.',
    [
      'https://wiki-ir.org/tokenization-stemming',
      'https://wiki-ir.org/inverted-index',
      'https://webdocs.dev/xss-prevention-patterns',
    ]
  ),
  seed(
    'doc-trie',
    'https://algo-press.edu/tries-prefix-trees',
    'algo-press.edu',
    'Prefix Tries for Instant Query Autocomplete',
    'Algorithms',
    ['Character Edge Layout', 'Frequency-Weighted Suggestions', 'Memory vs Latency Tradeoffs'],
    'A trie, or prefix tree, stores strings by sharing common prefixes along root-to-node paths. Searching for all words starting with a prefix of length k takes O(k) time to descend to the prefix node, independent of dictionary size. Search engines insert indexed vocabulary terms and popular query bigrams into a trie weighted by frequency, returning top autocomplete completions on every keystroke in under a millisecond. Compressed radix trees merge single-child chains to reduce memory overhead for large vocabularies spanning millions of indexed documents.',
    [
      'https://wiki-ir.org/inverted-index',
      'https://algo-press.edu/edit-distance-spellcheck',
      'https://algo-press.edu/bloom-filters',
    ]
  ),
  seed(
    'doc-edit-distance',
    'https://algo-press.edu/edit-distance-spellcheck',
    'algo-press.edu',
    'Damerau-Levenshtein Distance and Spell Correction',
    'Algorithms',
    ['Insertion Deletion Substitution Transposition', 'Dynamic Programming Matrix', 'Did You Mean Ranking'],
    'Spelling correction powers "Did you mean?" suggestions whenever a search query contains a typo or transposed letters. Damerau-Levenshtein edit distance counts the minimum number of insertions, deletions, substitutions, and adjacent character transpositions required to transform one word into another. A classic dynamic programming grid computes exact distance in O(mn) time. To avoid comparing against every rare word blindly, search engines filter candidates by length difference, restrict maximum edit distance to 1 or 2, and break ties using corpus term frequency so common vocabulary terms win.',
    [
      'https://algo-press.edu/tries-prefix-trees',
      'https://wiki-ir.org/tokenization-stemming',
      'https://algo-press.edu/dynamic-programming-intro',
    ]
  ),
  seed(
    'doc-bloom',
    'https://algo-press.edu/bloom-filters',
    'algo-press.edu',
    'Bloom Filters: Probabilistic Set Membership',
    'Algorithms',
    ['Bit Arrays and k Hash Functions', 'False Positive Probability', 'Search Engine and Crawler Uses'],
    'A Bloom filter is a compact bit array that answers whether an element might be in a set or is definitely absent. Inserting a key flips k bits computed by independent hash functions; querying checks whether all k bits are set. Zero false negatives are guaranteed, while a tunable false-positive rate trades space for accuracy. Web crawlers rely on Bloom filters to deduplicate billions of discovered URLs in memory, and storage engines like LSM-trees place one Bloom filter per SSTable file to skip unnecessary disk reads during point lookups.',
    [
      'https://systems.dev/lsm-trees',
      'https://wiki-ir.org/web-crawling-frontier',
      'https://algo-press.edu/hash-tables-collisions',
    ]
  ),
  seed(
    'doc-kmp',
    'https://algo-press.edu/kmp-string-matching',
    'algo-press.edu',
    'Knuth-Morris-Pratt Linear-Time String Matching',
    'Algorithms',
    ['Longest Proper Prefix Suffix Table', 'Avoiding Backtracking', 'Comparing with Inverted Indexes'],
    'The Knuth-Morris-Pratt (KMP) algorithm locates occurrences of a pattern inside text in guaranteed O(n + m) time without backtracking the text pointer. It precomputes a failure table (LPS array) telling the matcher how far to shift the pattern when a mismatch occurs after partial progress. While full-text search engines use inverted indexes to skip non-matching documents altogether, linear string matchers like KMP, Boyer-Moore, and Aho-Corasick remain essential for scanning inside single documents, log viewers, code search, and multi-pattern keyword filters.',
    [
      'https://wiki-ir.org/inverted-index',
      'https://algo-press.edu/tries-prefix-trees',
    ]
  ),
  seed(
    'doc-graphs',
    'https://algo-press.edu/graph-traversal-bfs-dfs',
    'algo-press.edu',
    'Graph Traversal: Breadth-First and Depth-First Search',
    'Algorithms',
    ['Queue vs Stack Exploration', 'Shortest Paths in Unweighted Graphs', 'Cycle Detection'],
    'Graphs model linked web pages, dependency trees, social networks, and road maps. Breadth-first search (BFS) explores vertices layer by layer using a FIFO queue, naturally finding shortest hop paths and driving polite web crawler frontiers. Depth-first search (DFS) plunges down each branch via recursion or an explicit stack, making it ideal for topological sorting, cycle detection, and finding strongly connected components across web link graphs. Both traversals run in O(V + E) linear time using adjacency lists.',
    [
      'https://wiki-ir.org/pagerank-algorithm',
      'https://wiki-ir.org/web-crawling-frontier',
      'https://algo-press.edu/dijkstra-shortest-path',
    ]
  ),
  seed(
    'doc-dijkstra',
    'https://algo-press.edu/dijkstra-shortest-path',
    'algo-press.edu',
    'Dijkstra Shortest Path and Priority Queues',
    'Algorithms',
    ['Greedy Edge Relaxation', 'Binary Heaps and Complexity', 'A* Heuristic Extension'],
    'Dijkstra algorithm solves the single-source shortest path problem on graphs with non-negative edge weights. By maintaining a min-priority queue of frontier vertices ordered by tentative distance, it greedily settles the closest unvisited vertex and relaxes all outgoing edges. Using a binary heap yields O((V + E) log V) runtime. Adding an admissible distance heuristic transforms Dijkstra into A* search, pruning irrelevant branches during map routing and game pathfinding.',
    [
      'https://algo-press.edu/graph-traversal-bfs-dfs',
      'https://algo-press.edu/hash-tables-collisions',
    ]
  ),
  seed(
    'doc-hash-tables',
    'https://algo-press.edu/hash-tables-collisions',
    'algo-press.edu',
    'Hash Tables, Open Addressing, and Load Factors',
    'Algorithms',
    ['Separate Chaining vs Linear Probing', 'Robin Hood Hashing', 'Consistent Hashing Preview'],
    'Hash tables provide average O(1) lookup, insertion, and deletion by mapping keys through a hash function into array slots. Collisions are resolved either via separate chaining with linked lists or open addressing strategies such as linear probing, quadratic probing, and Robin Hood hashing. Keeping the load factor below roughly 0.75 before resizing prevents clustering slowdowns. Search engine dictionaries, document forward indexes, and HTTP caches all rely on carefully tuned hash maps for low-latency lookups.',
    [
      'https://algo-press.edu/bloom-filters',
      'https://systems.dev/consistent-hashing',
      'https://wiki-ir.org/inverted-index',
    ]
  ),
  seed(
    'doc-dp',
    'https://algo-press.edu/dynamic-programming-intro',
    'algo-press.edu',
    'Dynamic Programming: Memoization and Tabulation',
    'Algorithms',
    ['Optimal Substructure', 'Overlapping Subproblems', 'Space Optimization'],
    'Dynamic programming decomposes complex optimization problems into overlapping subproblems whose solutions are stored rather than recomputed. Top-down memoization wraps natural recursion with a cache table, while bottom-up tabulation fills an array iteratively in dependency order. Edit distance spell checking, sequence alignment, knapsack packing, and shortest path algorithms all exploit optimal substructure to turn exponential brute force searches into tractable polynomial-time algorithms.',
    [
      'https://algo-press.edu/edit-distance-spellcheck',
      'https://algo-press.edu/kmp-string-matching',
    ]
  ),
  seed(
    'doc-lsm',
    'https://systems.dev/lsm-trees',
    'systems.dev',
    'Log-Structured Merge Trees for Write-Heavy Storage',
    'Systems',
    ['Memtable and Write-Ahead Log', 'SSTable Compaction', 'Read Amplification and Bloom Filters'],
    'Log-structured merge trees (LSM-trees) optimize storage engines for high write throughput by turning random updates into sequential appends. Incoming writes land in a sorted in-memory memtable backed by a sequential write-ahead log (WAL) for crash durability. When the memtable fills, it flushes immutably to disk as a sorted string table (SSTable). Background compaction merges overlapping SSTables to reclaim overwritten keys and bound read amplification, while per-file Bloom filters and sparse indexes accelerate lookups. Modern search indexes and key-value databases like RocksDB and Lucene segments share this immutable-segment architecture.',
    [
      'https://algo-press.edu/bloom-filters',
      'https://systems.dev/btree-vs-lsm',
      'https://systems.dev/write-ahead-logging',
      'https://wiki-ir.org/inverted-index',
    ]
  ),
  seed(
    'doc-btree',
    'https://systems.dev/btree-vs-lsm',
    'systems.dev',
    'B-Trees vs LSM-Trees in Modern Databases',
    'Systems',
    ['In-Place Page Updates', 'Range Scan Locality', 'Choosing the Right Engine'],
    'Relational databases like PostgreSQL and MySQL traditionally rely on B+ trees for indexing. Each B+ tree node aligns with a fixed disk page (typically 8 KB or 16 KB), keeping tree height shallow so point reads touch only three or four pages and range scans traverse linked leaf nodes sequentially. LSM-trees excel at write-intensive workloads, time-series ingestion, and immutable search segments, whereas B-trees offer predictable read latency without compaction pauses. Comparing write amplification, read amplification, and space amplification clarifies which layout fits each workload.',
    [
      'https://systems.dev/lsm-trees',
      'https://systems.dev/postgres-mvcc',
      'https://systems.dev/write-ahead-logging',
    ]
  ),
  seed(
    'doc-wal',
    'https://systems.dev/write-ahead-logging',
    'systems.dev',
    'Write-Ahead Logging and Crash Recovery',
    'Systems',
    ['Durability Before Mutation', 'Checkpoints and Log Truncation', 'fsync Tradeoffs'],
    'Write-ahead logging (WAL) guarantees atomicity and durability when power fails mid-transaction. Before modifying any data page or in-memory index structure, the storage engine appends a description of the change to a sequential log file and flushes it with fsync. After a crash, recovery replays committed records and rolls back incomplete transactions to restore a consistent state. Periodic checkpoints bound replay time so restarts stay fast even under sustained write loads.',
    [
      'https://systems.dev/lsm-trees',
      'https://systems.dev/btree-vs-lsm',
      'https://systems.dev/raft-consensus',
    ]
  ),
  seed(
    'doc-cache',
    'https://systems.dev/caching-strategies',
    'systems.dev',
    'Caching Strategies: LRU, LFU, and Query Caches',
    'Systems',
    ['Cache-Aside vs Write-Through', 'Eviction Policies', 'Preventing Cache Stampedes'],
    'Effective caching cuts tail latency dramatically across web services and search engines. Popular query strings follow a Zipfian power-law distribution where a small fraction of queries account for most traffic, making an LRU (least recently used) or W-TinyLFU cache extraordinarily effective. Cache-aside lets applications populate missing entries lazily, while write-through updates both cache and backing store synchronously. Request coalescing and randomized TTL jitter prevent cache stampedes when a hot entry expires under heavy concurrent load.',
    [
      'https://systems.dev/consistent-hashing',
      'https://wiki-ir.org/inverted-index',
      'https://net-guide.io/http-caching-headers',
    ]
  ),
  seed(
    'doc-consistent-hash',
    'https://systems.dev/consistent-hashing',
    'systems.dev',
    'Consistent Hashing and Distributed Sharding',
    'Systems',
    ['Hash Ring Layout', 'Virtual Nodes for Balance', 'Rebalancing Minimal Keys'],
    'When sharding a cache or distributed search index across N servers, naive modulo hashing (hash(key) mod N) remaps nearly every key whenever a node joins or leaves. Consistent hashing maps both keys and nodes onto a circular hash ring so adding or removing a machine relocates only roughly 1/N of keys. Assigning multiple virtual nodes per physical server smooths load distribution across heterogeneous hardware and avoids hot shards.',
    [
      'https://systems.dev/caching-strategies',
      'https://algo-press.edu/hash-tables-collisions',
      'https://systems.dev/raft-consensus',
    ]
  ),
  seed(
    'doc-raft',
    'https://systems.dev/raft-consensus',
    'systems.dev',
    'Raft Consensus: Leader Election and Log Replication',
    'Systems',
    ['Terms and Heartbeats', 'Majority Quorums', 'Safety Guarantees'],
    'Raft is a distributed consensus algorithm designed to be easier to reason about than Paxos while delivering identical fault-tolerance guarantees. Nodes operate as leader, follower, or candidate across monotonically increasing terms. When a follower stops receiving leader heartbeats, it starts an election requiring votes from a strict majority quorum. All state changes flow through the leader replicated log and commit only once persisted by a majority, guaranteeing split-brain prevention across network partitions.',
    [
      'https://systems.dev/write-ahead-logging',
      'https://systems.dev/consistent-hashing',
      'https://systems.dev/cap-theorem',
    ]
  ),
  seed(
    'doc-cap',
    'https://systems.dev/cap-theorem',
    'systems.dev',
    'CAP Theorem and PACELC Tradeoffs in Practice',
    'Systems',
    ['Consistency vs Availability', 'Network Partitions', 'Latency in Normal Operation'],
    'The CAP theorem states that during a network partition, a distributed data store must choose between linearizable consistency and continuous availability for every non-failing node. Because real networks drop packets, systems cannot opt out of partition tolerance. The PACELC extension adds that even when networks are healthy, engineers trade latency against consistency. Distributed search clusters frequently favor availability and eventual consistency for index updates so queries remain responsive during shard replication.',
    [
      'https://systems.dev/raft-consensus',
      'https://systems.dev/consistent-hashing',
    ]
  ),
  seed(
    'doc-mvcc',
    'https://systems.dev/postgres-mvcc',
    'systems.dev',
    'Multi-Version Concurrency Control (MVCC) Explained',
    'Systems',
    ['Snapshot Isolation', 'Readers Never Block Writers', 'Vacuum and Garbage Collection'],
    'Multi-Version Concurrency Control allows concurrent readers and writers to operate without taking heavy table locks. Instead of overwriting rows in place, MVCC appends new row versions tagged with transaction IDs so each reader sees a consistent snapshot from the moment its query began. Periodic vacuuming reclaims obsolete dead tuples once no active transaction needs them, keeping disk usage bounded and query scans fast.',
    [
      'https://systems.dev/btree-vs-lsm',
      'https://systems.dev/sql-query-planning',
    ]
  ),
  seed(
    'doc-sql-plan',
    'https://systems.dev/sql-query-planning',
    'systems.dev',
    'SQL Query Optimization and Execution Plans',
    'Systems',
    ['Cost-Based Optimizers', 'Nested Loop, Hash, and Merge Joins', 'Composite Index Ordering'],
    'A relational query planner converts declarative SQL into a physical tree of scan, filter, sort, and join operators. Using table cardinality statistics and value histograms, the cost-based optimizer compares sequential scans against B-tree index lookups and selects between nested loop, hash join, and sort-merge join algorithms. Ordering columns inside composite indexes by equality predicates before range predicates maximizes selectivity and avoids costly filesorts.',
    [
      'https://systems.dev/btree-vs-lsm',
      'https://systems.dev/postgres-mvcc',
      'https://wiki-ir.org/query-parsing',
    ]
  ),
  seed(
    'doc-http',
    'https://net-guide.io/http-fundamentals',
    'net-guide.io',
    'HTTP/2, HTTP/3, and Multiplexed Web Transport',
    'Networking',
    ['Request Methods and Status Codes', 'Header Compression and Streams', 'QUIC over UDP'],
    'HTTP powers communication between browsers, APIs, and web crawlers. HTTP/1.1 suffered from head-of-line blocking over sequential TCP connections. HTTP/2 introduced binary framing, HPACK header compression, and multiplexed streams over a single TLS connection. HTTP/3 goes further by migrating transport to QUIC over UDP, eliminating TCP head-of-line blocking during packet loss and cutting connection handshake latency with 0-RTT resumption.',
    [
      'https://net-guide.io/dns-resolution',
      'https://net-guide.io/tls-handshake',
      'https://net-guide.io/http-caching-headers',
      'https://wiki-ir.org/web-crawling-frontier',
    ]
  ),
  seed(
    'doc-dns',
    'https://net-guide.io/dns-resolution',
    'net-guide.io',
    'How DNS Resolution Works Step by Step',
    'Networking',
    ['Recursive Resolvers and Root Hints', 'Authoritative Nameservers', 'TTL Caching and Security'],
    'Every web request begins by translating a human-readable domain name into an IP address through the Domain Name System (DNS). A stub resolver queries a recursive resolver, which walks the hierarchy from root servers to top-level domain servers and finally to the authoritative nameserver holding the A, AAAA, or CNAME record. Responses carry a time-to-live (TTL) enabling hierarchical caching. Search crawlers verify resolved IPs immediately before opening sockets to avoid DNS rebinding attacks targeting private networks.',
    [
      'https://net-guide.io/http-fundamentals',
      'https://wiki-ir.org/web-crawling-frontier',
      'https://net-guide.io/tls-handshake',
    ]
  ),
  seed(
    'doc-tls',
    'https://net-guide.io/tls-handshake',
    'net-guide.io',
    'TLS 1.3 Handshake and Forward Secrecy',
    'Networking',
    ['One Round-Trip Key Exchange', 'Certificate Chains', 'AEAD Symmetric Encryption'],
    'Transport Layer Security (TLS) encrypts web traffic and authenticates server identities using X.509 certificate chains rooted in trusted certificate authorities. TLS 1.3 streamlined the handshake to a single round trip using ephemeral Diffie-Hellman key exchange, guaranteeing perfect forward secrecy even if a server private key leaks later. After negotiation, both sides switch to fast authenticated encryption ciphers such as AES-GCM or ChaCha20-Poly1305.',
    [
      'https://net-guide.io/http-fundamentals',
      'https://webdocs.dev/xss-prevention-patterns',
    ]
  ),
  seed(
    'doc-http-cache',
    'https://net-guide.io/http-caching-headers',
    'net-guide.io',
    'HTTP Caching with ETag and Cache-Control',
    'Networking',
    ['Freshness vs Validation', 'Conditional GET Requests', 'Stale-While-Revalidate'],
    'HTTP caching headers reduce bandwidth and let crawlers avoid re-downloading unchanged web pages. Cache-Control directives like max-age, immutable, and public govern how long responses stay fresh in browsers and CDNs. When stale, clients send conditional requests with If-None-Match (ETag) or If-Modified-Since so servers can reply with a lightweight 304 Not Modified response rather than re-transmitting the entire HTML body.',
    [
      'https://net-guide.io/http-fundamentals',
      'https://systems.dev/caching-strategies',
      'https://wiki-ir.org/web-crawling-frontier',
    ]
  ),
  seed(
    'doc-html-parse',
    'https://webdocs.dev/html-parsing-sanitization',
    'webdocs.dev',
    'HTML Parsing and Safe Content Extraction',
    'Web Engineering',
    ['Removing Scripts and Boilerplate', 'Entity Decoding', 'Resolving Relative URLs'],
    'Extracting clean text from real-world HTML requires stripping non-prose tags including script, style, noscript, svg, and template blocks before removing markup tags. Boilerplate navigation bars, headers, and footers should be down-weighted or excluded in favor of semantic main and article landmarks so search snippets stay relevant. Decoding named and numeric HTML entities turns markup back into readable punctuation, while resolving relative anchor hrefs against the document base URL builds accurate crawl graphs.',
    [
      'https://wiki-ir.org/web-crawling-frontier',
      'https://webdocs.dev/xss-prevention-patterns',
      'https://wiki-ir.org/snippet-generation',
    ]
  ),
  seed(
    'doc-xss',
    'https://webdocs.dev/xss-prevention-patterns',
    'webdocs.dev',
    'Cross-Site Scripting Prevention and Safe Rendering',
    'Web Engineering',
    ['Context-Aware Escaping', 'Structured Rendering Over Raw HTML', 'URL Scheme Allowlists'],
    'Cross-site scripting (XSS) occurs when untrusted text executes as script inside a victim browser. Search engines are prime targets because they display snippets, titles, and links harvested from arbitrary web pages. Defenses start with rendering structured plain text through framework bindings rather than innerHTML or raw HTML injection. Dynamic links must validate URL schemes against an explicit allowlist of http and https, blocking javascript: and data: payloads completely.',
    [
      'https://webdocs.dev/html-parsing-sanitization',
      'https://wiki-ir.org/snippet-generation',
      'https://net-guide.io/tls-handshake',
    ]
  ),
  seed(
    'doc-markov',
    'https://mathlib.org/markov-chains',
    'mathlib.org',
    'Markov Chains and Stationary Distributions',
    'Mathematics',
    ['Transition Matrices', 'Irreducibility and Aperiodicity', 'Connection to PageRank'],
    'A Markov chain models random transitions between states where the next state depends solely on the current state. When represented as a stochastic transition matrix P, a chain that is irreducible and aperiodic converges to a unique stationary distribution satisfying pi = pi P regardless of starting vector. PageRank constructs precisely such an ergodic Markov chain over the web graph by blending hyperlink transitions with random teleportation, guaranteeing rapid power-iteration convergence.',
    [
      'https://wiki-ir.org/pagerank-algorithm',
      'https://mathlib.org/linear-algebra-vectors',
      'https://mathlib.org/probability-distributions',
    ]
  ),
  seed(
    'doc-linalg',
    'https://mathlib.org/linear-algebra-vectors',
    'mathlib.org',
    'Vectors, Dot Products, and Cosine Similarity',
    'Mathematics',
    ['Norms and Angles', 'Sparse Vector Storage', 'Eigenvectors in Ranking'],
    'Linear algebra provides the geometry behind modern search and recommendation engines. Representing documents as sparse term-weight vectors enables fast dot products and cosine similarity calculations measuring semantic overlap independent of length. Eigenvectors reveal dominant structural modes inside graphs: the principal eigenvector of the Google matrix gives every page stationary PageRank authority score.',
    [
      'https://wiki-ir.org/tfidf-foundations',
      'https://mathlib.org/markov-chains',
    ]
  ),
  seed(
    'doc-prob',
    'https://mathlib.org/probability-distributions',
    'mathlib.org',
    'Zipf Law, Power Laws, and Term Distributions',
    'Mathematics',
    ['Natural Language Skew', 'Heavy Tails in Search Queries', 'Implications for Indexing'],
    'Word frequencies in natural language follow Zipf law: the rank-r most frequent word appears roughly 1/r as often as the most common word. A tiny set of stopwords accounts for over a third of all tokens, while half of a vocabulary may occur only once. Search engines exploit this extreme skew everywhere—stopword lists shrink posting lists, variable-byte coding compresses frequent gaps, LRU caches absorb hot queries, and BM25 IDF weights down-rank ubiquitous terms automatically.',
    [
      'https://wiki-ir.org/bm25-ranking',
      'https://systems.dev/caching-strategies',
      'https://mathlib.org/markov-chains',
    ]
  ),
  seed(
    'doc-compiler',
    'https://cs-notes.org/compilers-recursive-descent',
    'cs-notes.org',
    'Recursive Descent Parsing and Operator Precedence',
    'Algorithms',
    ['Grammar Productions', 'Predictive Lookahead', 'AST Evaluation'],
    'Recursive descent is a clear, maintainable top-down parsing technique where each grammar rule maps directly to a function. By layering rules from lowest precedence (OR) to highest precedence (parentheses, phrases, unary NOT), a parser constructs unambiguous abstract syntax trees without external generator tools. Clean lookahead tokens let the parser recover gracefully from unclosed quotes or stray operators in interactive tools like search bars and calculators.',
    [
      'https://wiki-ir.org/query-parsing',
      'https://algo-press.edu/graph-traversal-bfs-dfs',
    ]
  ),
  seed(
    'doc-search-eval',
    'https://cs-notes.org/evaluation-precision-recall-ndcg',
    'cs-notes.org',
    'Evaluating Search Quality: Precision, Recall, and NDCG',
    'Search & IR',
    ['Precision vs Recall Curves', 'Mean Reciprocal Rank', 'Discounted Cumulative Gain'],
    'Building a ranking algorithm means measuring whether changes actually improve results. Precision measures the fraction of returned documents that are relevant, while recall measures the fraction of all relevant documents retrieved. Because users rarely look past the first page, rank-aware metrics matter most: Mean Reciprocal Rank (MRR) scores the position of the first relevant result, and Normalized Discounted Cumulative Gain (NDCG) awards graded relevance discounted logarithmically with rank position.',
    [
      'https://wiki-ir.org/bm25-ranking',
      'https://wiki-ir.org/pagerank-algorithm',
      'https://wiki-ir.org/tfidf-foundations',
    ]
  ),
];
