import * as cheerio from 'cheerio';

export const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
  'Accept-Language': 'es-AR,es;q=0.9,en;q=0.8',
};

export async function fetchWithRetry(url, { timeoutMs = 15000, retries = 2, headers = {} } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        headers: { ...DEFAULT_HEADERS, ...headers },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} for ${url}`);
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export async function fetchText(url, opts) {
  const res = await fetchWithRetry(url, opts);
  return res.text();
}

export async function fetchJson(url, opts) {
  const res = await fetchWithRetry(url, {
    ...opts,
    headers: { Accept: 'application/json', ...(opts?.headers || {}) },
  });
  return res.json();
}

export function decodeHtmlText(html) {
  if (!html) return '';
  const $ = cheerio.load(`<div>${html}</div>`, { decodeEntities: true });
  return $('div').text().replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

const NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'iframe',
  'ins',
  'svg',
  'form',
  'button',
  'nav',
  'aside',
  'figure figcaption',
  '.sharedaddy',
  '.jp-relatedposts',
  '.yarpp-related',
  '.related-posts',
  '.code-block',
  '.ai-viewport-1',
  '.ai-viewport-2',
  '.ai-viewport-3',
  '.ads',
  '.ad-container',
  '.publicidad',
  '.social-share',
  '.share-buttons',
  '.wp-block-embed',
  '.twitter-tweet',
  '.instagram-media',
  '[class*="banner"]',
  '[class*="promo"]',
  '[class*="related"]',
  '[class*="share"]',
  '[class*="newsletter"]',
  '[id*="ads"]',
];

const NOISE_LINE_PATTERNS = [
  /^la entrada .+ aparece primero en /i,
  /^(leé|lee|leer|ver) también:?/i,
  /^(te puede interesar|notas relacionadas|más noticias|seguinos en|compartir en):?/i,
  /^seguinos en nuestras redes/i,
  /^suscribite a/i,
  /^foto:?\s*$/i,
];

/**
 * Extracts clean plain-text paragraphs from an HTML fragment.
 */
export function htmlToCleanParagraphs(html) {
  if (!html) return [];
  const $ = cheerio.load(`<div id="root">${html}</div>`, { decodeEntities: true });
  const root = $('#root');
  root.find(NOISE_SELECTORS.join(', ')).remove();

  // Replace <br> with newline markers so div-based editors (like BHInfo) split cleanly
  root.find('br').replaceWith('\n');

  const paragraphs = [];
  const blocks = root.find('p, h2, h3, h4, li, blockquote, div');

  if (blocks.length > 0) {
    blocks.each((_, el) => {
      const $el = $(el);
      // Skip wrapper divs that contain child block elements
      if (el.tagName === 'div' && $el.find('p, div, h2, h3, h4, ul, ol, blockquote').length > 0) {
        return;
      }
      const raw = $el.text().replace(/\u00a0/g, ' ');
      for (const chunk of raw.split(/\n+/)) {
        const clean = chunk.replace(/\s+/g, ' ').trim();
        if (!clean || clean.length < 3) continue;
        if (NOISE_LINE_PATTERNS.some((re) => re.test(clean))) continue;
        // Avoid exact consecutive duplicates
        if (paragraphs[paragraphs.length - 1] !== clean) {
          paragraphs.push(clean);
        }
      }
    });
  }

  if (paragraphs.length === 0) {
    const fallback = root.text().replace(/\u00a0/g, ' ');
    for (const chunk of fallback.split(/\n+/)) {
      const clean = chunk.replace(/\s+/g, ' ').trim();
      if (clean && !NOISE_LINE_PATTERNS.some((re) => re.test(clean))) {
        paragraphs.push(clean);
      }
    }
  }

  return paragraphs;
}

export function paragraphsToPlainText(paragraphs) {
  return paragraphs.join('\n\n').trim();
}

export function paragraphsToCleanHtml(paragraphs) {
  return paragraphs.map((p) => `<p>${escapeXml(p)}</p>`).join('\n');
}

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function stripInvalidXmlChars(str) {
  // Remove XML 1.0 illegal control characters
  return String(str ?? '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

export function wrapCdata(str) {
  const safe = stripInvalidXmlChars(str).replace(/]]>/g, ']]]]><![CDATA[>');
  return `<![CDATA[${safe}]]>`;
}

export function guessImageMimeType(url) {
  if (!url) return 'image/jpeg';
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

export function normalizeUrl(url, baseUrl) {
  if (!url) return '';
  try {
    return new URL(url.trim(), baseUrl).href;
  } catch {
    return '';
  }
}

const SPANISH_MONTHS = {
  ene: 0, enero: 0,
  feb: 1, febrero: 1,
  mar: 2, marzo: 2,
  abr: 3, abril: 3,
  may: 4, mayo: 4,
  jun: 5, junio: 5,
  jul: 6, julio: 6,
  ago: 7, agosto: 7,
  sep: 8, sept: 8, septiembre: 8, set: 8, setiembre: 8,
  oct: 9, octubre: 9,
  nov: 10, noviembre: 10,
  dic: 11, diciembre: 11,
};

/**
 * Parses BHInfo-style local Argentina dates like "08:29, 20-dic" into UTC ISO string.
 */
export function parseBHInfoDate(str, referenceDate = new Date()) {
  if (!str) return null;
  const m = str.match(/(\d{1,2}):(\d{2}),\s*(\d{1,2})-([a-záéíóú]+)/i);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  const day = Number(m[3]);
  const monthKey = m[4].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const month = SPANISH_MONTHS[monthKey];
  if (month === undefined) return null;

  let year = referenceDate.getUTCFullYear();
  // Handle December/January year rollover
  let dt = new Date(Date.UTC(year, month, day, hour + 3, minute, 0)); // Argentina is UTC-3
  if (dt.getTime() - referenceDate.getTime() > 1000 * 60 * 60 * 24 * 15) {
    dt = new Date(Date.UTC(year - 1, month, day, hour + 3, minute, 0));
  }
  return dt.toISOString();
}

export function toValidIsoDate(input, fallback = new Date()) {
  if (!input) return fallback.toISOString();
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return fallback.toISOString();
  return d.toISOString();
}

export function toRfc822Date(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return new Date().toUTCString();
  return d.toUTCString();
}
