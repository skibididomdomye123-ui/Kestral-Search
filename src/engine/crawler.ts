import { normalizeUrl, safeDomainFromUrl } from './tokenizer';

export interface ParsedHtmlPage {
  title: string;
  summary: string;
  headings: string[];
  body: string;
  links: string[];
}

const ENTITY_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  copy: '©',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (_match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
    }
    return ENTITY_MAP[entity.toLowerCase()] ?? ' ';
  });
}

function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function stripTagsToText(html: string): string {
  return collapseWhitespace(decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')));
}

/**
 * Pure from-scratch HTML extractor: strips non-content blocks, extracts title,
 * meta description, h1-h3 headings, readable body text, and safe http/https outlinks.
 */
export function parseHtmlDocument(html: string, baseUrl: string): ParsedHtmlPage {
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, ' ');

  // Extract <title>
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(withoutComments);
  const title = titleMatch ? stripTagsToText(titleMatch[1]).slice(0, 180) : safeDomainFromUrl(baseUrl);

  // Extract <meta name="description">
  let summary = '';
  const metaRegex = /<meta\s+[^>]*>/gi;
  let metaMatch: RegExpExecArray | null;
  while ((metaMatch = metaRegex.exec(withoutComments)) !== null) {
    const tag = metaMatch[0];
    if (/name\s*=\s*["']description["']/i.test(tag) || /property\s*=\s*["']og:description["']/i.test(tag)) {
      const contentMatch = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (contentMatch) {
        summary = collapseWhitespace(decodeHtmlEntities(contentMatch[1] ?? contentMatch[2] ?? '')).slice(0, 320);
        if (summary) break;
      }
    }
  }

  // Extract links before stripping nav/footer so site topology is preserved
  const linksSet = new Set<string>();
  const linkRegex = /<a\s+[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = linkRegex.exec(withoutComments)) !== null) {
    const rawHref = (linkMatch[1] ?? linkMatch[2] ?? linkMatch[3] ?? '').trim();
    if (!rawHref || rawHref.startsWith('#') || /^(mailto|javascript|tel|data):/i.test(rawHref)) {
      continue;
    }
    try {
      const resolved = new URL(rawHref, baseUrl);
      if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') continue;
      if (/\.(pdf|png|jpe?g|gif|webp|svg|ico|zip|gz|tar|mp4|mp3|css|js|json|xml)$/i.test(resolved.pathname)) {
        continue;
      }
      linksSet.add(normalizeUrl(resolved.toString()));
      if (linksSet.size >= 40) break;
    } catch {
      continue;
    }
  }

  // Strip script, style, noscript, svg, iframe, form, head
  let cleaned = withoutComments
    .replace(/<(script|style|noscript|svg|iframe|head|template|canvas|object)[^>]*>[\s\S]*?<\/\1>/gi, ' ');

  // Extract h1-h3 headings
  const headings: string[] = [];
  const headingRegex = /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi;
  let hMatch: RegExpExecArray | null;
  while ((hMatch = headingRegex.exec(cleaned)) !== null) {
    const text = stripTagsToText(hMatch[1]);
    if (text && text.length >= 2 && text.length <= 160 && !headings.includes(text)) {
      headings.push(text);
    }
    if (headings.length >= 16) break;
  }

  // Prefer <main> or <article> content if substantive
  const mainMatch = /<(main|article)[^>]*>([\s\S]*?)<\/\1>/i.exec(cleaned);
  let bodySource = cleaned;
  if (mainMatch) {
    const candidateText = stripTagsToText(mainMatch[2]);
    if (candidateText.length >= 180) {
      bodySource = mainMatch[2];
    }
  } else {
    bodySource = cleaned.replace(/<(nav|footer|aside|header)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  }

  const body = stripTagsToText(bodySource).slice(0, 24000);
  const finalSummary = summary || body.slice(0, 220);

  return {
    title: title || safeDomainFromUrl(baseUrl),
    summary: finalSummary,
    headings,
    body: body || finalSummary,
    links: Array.from(linksSet),
  };
}

/**
 * Pure IP address classifier used by the server-side SSRF guard.
 * Blocks loopback, RFC1918 private, link-local / cloud metadata, CGNAT,
 * multicast, unspecified, and IPv6 private/loopback ranges.
 */
export function isPrivateOrBlockedIp(ip: string): boolean {
  const trimmed = ip.trim().toLowerCase();
  if (!trimmed) return true;

  // Handle IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1)
  if (trimmed.startsWith('::ffff:')) {
    return isPrivateOrBlockedIp(trimmed.slice(7));
  }

  // IPv4 check
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    const c = Number(ipv4Match[3]);
    const d = Number(ipv4Match[4]);
    if ([a, b, c, d].some((n) => n < 0 || n > 255)) return true;
    if (a === 0) return true; // 0.0.0.0/8 unspecified
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  // IPv6 check
  if (trimmed.includes(':')) {
    if (trimmed === '::' || trimmed === '::1') return true;
    if (trimmed.startsWith('fc') || trimmed.startsWith('fd')) return true; // ULA fc00::/7
    if (trimmed.startsWith('fe8') || trimmed.startsWith('fe9') || trimmed.startsWith('fea') || trimmed.startsWith('feb')) {
      return true; // link-local fe80::/10
    }
    if (trimmed.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export function validateCrawlUrlFormat(rawUrl: string): { valid: true; url: URL } | { valid: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { valid: false, reason: 'Please enter a valid URL starting with https:// or http://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only http:// and https:// URLs are allowed.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: 'URLs containing embedded credentials are not allowed.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return { valid: false, reason: 'Local and internal network hostnames cannot be crawled.' };
  }

  // Check literal IPv4 / IPv6 hostnames immediately
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (/^[\d.]+$/.test(bareHost) || bareHost.includes(':')) {
    if (isPrivateOrBlockedIp(bareHost)) {
      return { valid: false, reason: 'Private, loopback, or metadata IP addresses cannot be crawled.' };
    }
  }

  return { valid: true, url: parsed };
}
