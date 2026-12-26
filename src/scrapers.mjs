import * as cheerio from 'cheerio';
import { MAX_ITEMS_PER_FEED } from './portals.mjs';
import {
  decodeHtmlText,
  fetchJson,
  fetchText,
  htmlToCleanParagraphs,
  normalizeUrl,
  paragraphsToPlainText,
  parseBHInfoDate,
  toValidIsoDate,
} from './utils.mjs';

function pickBestWpImage(post, contentHtml) {
  const media = post._embedded?.['wp:featuredmedia']?.[0];
  if (media) {
    const sourceUrl = media.source_url || '';
    // Prefer raster jpg/png/webp over avif for maximum WordPress/Make compatibility
    if (sourceUrl && !sourceUrl.toLowerCase().endsWith('.avif')) {
      return sourceUrl;
    }
    const sizes = media.media_details?.sizes;
    if (sizes) {
      const preferredOrder = ['full', 'large', 'medium_large', '1536x1536', 'medium'];
      for (const key of preferredOrder) {
        const candidate = sizes[key]?.source_url;
        if (candidate && !candidate.toLowerCase().endsWith('.avif')) {
          return candidate;
        }
      }
      for (const s of Object.values(sizes)) {
        if (s?.source_url && !s.source_url.toLowerCase().endsWith('.avif')) {
          return s.source_url;
        }
      }
    }
    if (sourceUrl) return sourceUrl;
  }

  // Fallback: Yoast SEO og:image if exposed in WP REST API
  const yoastImg = post.yoast_head_json?.og_image?.[0]?.url;
  if (yoastImg) return yoastImg;

  // Fallback: first image inside article body
  if (contentHtml) {
    const $ = cheerio.load(contentHtml);
    const imgSrc = $('img').first().attr('src') || $('img').first().attr('data-src');
    if (imgSrc) return normalizeUrl(imgSrc, post.link);
  }
  return '';
}

async function scrapeWpFeedFallback(portal, portalCache = {}) {
  const xml = await fetchText(portal.feedUrl);
  const $ = cheerio.load(xml, { xmlMode: true });

  const entries = [];
  $('item').each((_, el) => {
    const $item = $(el);
    const link = $item.find('link').first().text().trim();
    const title = decodeHtmlText(decodeHtmlText($item.find('title').first().text()));
    const pubDate = $item.find('pubDate').first().text().trim();
    const descHtml = $item.find('description').first().text();
    const contentEncoded = $item.find('content\\:encoded').first().text();
    let feedImage =
      $item.find('enclosure').first().attr('url') ||
      $item.find('media\\:content').first().attr('url') ||
      '';
    if (!feedImage && descHtml) {
      const $d = cheerio.load(descHtml);
      feedImage = $d('img').first().attr('src') || '';
    }
    if (link && title) {
      entries.push({ link, title, pubDate, descHtml, contentEncoded, feedImage });
    }
  });

  const items = [];
  for (const entry of entries.slice(0, MAX_ITEMS_PER_FEED)) {
    const cached = portalCache[entry.link];
    if (cached && cached.contentText && cached.contentText.length > 200 && cached.image) {
      items.push({ ...cached, author: portal.name });
      continue;
    }

    let contentText = '';
    let image = normalizeUrl(entry.feedImage, entry.link);
    let pubDate = toValidIsoDate(entry.pubDate);

    // Try fetching full article page if feed only has a short excerpt
    if (!entry.contentEncoded) {
      try {
        const html = await fetchText(entry.link, { retries: 1 });
        const $a = cheerio.load(html);
        if (!image) {
          image = normalizeUrl($a('meta[property="og:image"]').attr('content') || '', entry.link);
        }
        const sel = portal.bodySelector || '.entry-content';
        const bodyEl = $a(sel).first().length ? $a(sel).first() : $a('.entry-content, article').first();
        const paragraphs = htmlToCleanParagraphs(bodyEl.html() || '');
        if (paragraphs.length > 0) {
          contentText = paragraphsToPlainText(paragraphs);
        }
      } catch (err) {
        console.warn(`  [${portal.name}] Feed article HTML fallback skipped (${entry.link}): ${err.message}`);
      }
    }

    if (!contentText) {
      const fallbackHtml = entry.contentEncoded || entry.descHtml || '';
      contentText = paragraphsToPlainText(htmlToCleanParagraphs(fallbackHtml)) || entry.title;
    }

    items.push({
      title: entry.title,
      link: entry.link,
      pubDate,
      image,
      author: portal.name,
      contentText,
      excerpt: paragraphsToPlainText(htmlToCleanParagraphs(entry.descHtml || '')).slice(0, 280),
    });
  }

  return items;
}

async function scrapeWordPressApi(portal, portalCache = {}) {
  const params = new URLSearchParams({
    per_page: String(MAX_ITEMS_PER_FEED),
    _embed: 'wp:featuredmedia',
    orderby: 'date',
    order: 'desc',
  });
  if (portal.categoryId) {
    params.set('categories', String(portal.categoryId));
  }

  const endpoint = `${portal.wpApiBase}/posts?${params.toString()}`;
  let posts;
  try {
    posts = await fetchJson(endpoint);
  } catch (apiErr) {
    if (portal.feedUrl) {
      console.warn(`  [${portal.name}] WP API failed (${apiErr.message}), trying official RSS feed fallback...`);
      return scrapeWpFeedFallback(portal, portalCache);
    }
    throw apiErr;
  }

  if (!Array.isArray(posts)) {
    throw new Error(`Unexpected WP API response for ${portal.name}`);
  }

  const items = [];
  for (const post of posts) {
    const title = decodeHtmlText(post.title?.rendered);
    const link = post.link;
    if (!title || !link) continue;

    const rawHtml = post.content?.rendered || '';
    let paragraphs = htmlToCleanParagraphs(rawHtml);
    if (paragraphs.length === 0 && post.excerpt?.rendered) {
      paragraphs = htmlToCleanParagraphs(post.excerpt.rendered);
    }

    const contentText = paragraphsToPlainText(paragraphs);
    const image = pickBestWpImage(post, rawHtml);
    const pubDate = toValidIsoDate(post.date_gmt ? `${post.date_gmt}Z` : post.date);

    items.push({
      title,
      link,
      pubDate,
      image,
      author: portal.name,
      contentText,
      excerpt: decodeHtmlText(post.excerpt?.rendered) || paragraphs[0] || '',
    });
  }

  return items;
}

/**
 * Decodes Next.js App Router streaming RSC Flight chunks from HTML.
 */
function parseNextFlightStream(html) {
  const chunks = [];
  const pushRe = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m;
  while ((m = pushRe.exec(html)) !== null) {
    try {
      chunks.push(JSON.parse(m[1]));
    } catch {
      // ignore malformed chunk
    }
  }
  const combined = chunks.join('');
  const buf = Buffer.from(combined, 'utf8');

  // Parse `<hexId>:T<hexByteLen>,<bytes>` text chunks accurately by UTF-8 byte length
  const textChunks = {};
  let offset = 0;
  while (offset < buf.length) {
    const lineEnd = buf.indexOf(0x0a, offset); // '\n'
    const colonIdx = buf.indexOf(0x3a, offset); // ':'
    if (colonIdx === -1 || (lineEnd !== -1 && colonIdx > lineEnd)) {
      if (lineEnd === -1) break;
      offset = lineEnd + 1;
      continue;
    }

    const id = buf.subarray(offset, colonIdx).toString('utf8');
    const tagByte = buf[colonIdx + 1];

    if (tagByte === 0x54 /* 'T' */) {
      const commaIdx = buf.indexOf(0x2c, colonIdx + 2);
      if (commaIdx !== -1 && (lineEnd === -1 || commaIdx < lineEnd)) {
        const lenHex = buf.subarray(colonIdx + 2, commaIdx).toString('utf8');
        const byteLen = parseInt(lenHex, 16);
        if (!Number.isNaN(byteLen) && byteLen >= 0) {
          const contentStart = commaIdx + 1;
          const contentEnd = Math.min(contentStart + byteLen, buf.length);
          textChunks[id] = buf.subarray(contentStart, contentEnd).toString('utf8');
          offset = contentEnd;
          continue;
        }
      }
    }

    if (lineEnd === -1) break;
    offset = lineEnd + 1;
  }

  return { combined, textChunks };
}

async function scrapeBHInfoArticle(url, portalName) {
  const html = await fetchText(url);
  const $ = cheerio.load(html);

  const ogTitle = ($('meta[property="og:title"]').attr('content') || '')
    .replace(/\s*-\s*BHInfo\s*$/i, '')
    .trim();
  const ogImage = $('meta[property="og:image"]').attr('content') || '';
  const ogDesc = $('meta[property="og:description"]').attr('content') || '';

  const { combined, textChunks } = parseNextFlightStream(html);

  let bodyHtml = '';
  const htmlPropMatch = combined.match(/"dangerouslySetInnerHTML":\{"__html":"((?:[^"\\]|\\.)*)"\}/);
  if (htmlPropMatch) {
    const val = JSON.parse(`"${htmlPropMatch[1]}"`);
    if (val.startsWith('$') && textChunks[val.slice(1)]) {
      bodyHtml = textChunks[val.slice(1)];
    } else if (!val.startsWith('$')) {
      bodyHtml = val;
    }
  }

  // Fallback: largest HTML-like text chunk in Flight stream
  if (!bodyHtml) {
    const htmlChunks = Object.values(textChunks).filter((t) => /<(div|p|br|b|strong)\b/i.test(t));
    htmlChunks.sort((a, b) => b.length - a.length);
    if (htmlChunks[0]) bodyHtml = htmlChunks[0];
  }

  // Extract publication timestamp located right near the article's header (before "Lo más leído")
  let pubDate = null;
  const headerSliceMatch = combined.match(
    /"border-b border-gray-300 pb-8"[\s\S]{0,1200}?"(\d{1,2}:\d{2},\s*\d{1,2}-[a-záéíóú]+)"/i
  );
  if (headerSliceMatch) {
    pubDate = parseBHInfoDate(headerSliceMatch[1]);
  }
  if (!pubDate) {
    const anyDateMatch = combined.match(/"(\d{1,2}:\d{2},\s*\d{1,2}-[a-záéíóú]+)"/i);
    if (anyDateMatch) pubDate = parseBHInfoDate(anyDateMatch[1]);
  }

  // Extract clean title from H1 inside RSC payload if og:title was truncated
  let title = ogTitle;
  const h1Match = combined.match(/"font-bold text-3xl md:text-5xl","children":"((?:[^"\\]|\\.)*)"/);
  if (h1Match) {
    try {
      title = JSON.parse(`"${h1Match[1]}"`).trim();
    } catch {
      // keep ogTitle
    }
  }

  const paragraphs = htmlToCleanParagraphs(bodyHtml);
  const contentText = paragraphs.length > 0 ? paragraphsToPlainText(paragraphs) : ogDesc;

  return {
    title: title || ogTitle,
    link: url,
    pubDate: toValidIsoDate(pubDate),
    image: normalizeUrl(ogImage, url),
    author: portalName,
    contentText,
    excerpt: ogDesc || paragraphs[0] || '',
  };
}

async function scrapeBHInfo(portal, portalCache) {
  const html = await fetchText(portal.url);
  const $ = cheerio.load(html);

  const urls = [];
  $('a[href*="/noticia/"]').each((_, el) => {
    const full = normalizeUrl($(el).attr('href'), portal.url);
    if (full && !urls.includes(full)) {
      urls.push(full);
    }
  });

  const targetUrls = urls.slice(0, MAX_ITEMS_PER_FEED);
  const items = [];

  for (const url of targetUrls) {
    const cached = portalCache[url];
    if (cached && cached.contentText && cached.contentText.length > 80 && cached.image) {
      items.push({ ...cached, author: portal.name });
      continue;
    }
    try {
      const article = await scrapeBHInfoArticle(url, portal.name);
      if (article.title) items.push(article);
    } catch (err) {
      console.warn(`  [BHInfo] Failed article ${url}: ${err.message}`);
      if (cached) items.push({ ...cached, author: portal.name });
    }
  }

  return items;
}

function parseLaNuevaUrlDate(url) {
  const m = url.match(/\/nota\/(\d{4})-(\d{1,2})-(\d{1,2})-(\d{1,2})-(\d{1,2})-(\d{1,2})-/);
  if (!m) return null;
  const [, y, mo, d, h, mi, s] = m.map(Number);
  // La Nueva URL timestamps are in Argentina local time (UTC-3)
  return new Date(Date.UTC(y, mo - 1, d, h + 3, mi, s)).toISOString();
}

async function scrapeLaNuevaArticle(url, portalName) {
  const html = await fetchText(url);
  const $ = cheerio.load(html);

  let ld = null;
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const parsed = JSON.parse($(el).html() || '');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const obj of list) {
        if (obj && (obj['@type'] === 'NewsArticle' || obj['@type'] === 'Article')) {
          ld = obj;
        }
      }
    } catch {
      // ignore invalid JSON-LD
    }
  });

  const rawTitle = ld?.headline || ld?.name || $('meta[property="og:title"]').attr('content') || $('h1').first().text();
  const title = decodeHtmlText(decodeHtmlText(rawTitle));
  const rawCopete = ld?.description || $('meta[property="og:description"]').attr('content') || '';
  const copete = decodeHtmlText(decodeHtmlText(rawCopete));
  const ldImage = typeof ld?.image === 'string' ? ld.image : Array.isArray(ld?.image) ? ld.image[0]?.url || ld.image[0] : ld?.image?.url;
  const image = normalizeUrl(ldImage || $('meta[property="og:image"]').attr('content') || '', url);
  const pubDate = toValidIsoDate(ld?.datePublished || parseLaNuevaUrlDate(url));

  const bodyContainer = $('.articulo__cuerpo').first();
  if (bodyContainer.length) {
    bodyContainer.find('.autor, .articulo__autor, [class*="autor"], [class*="author"]').remove();
  }
  const bodyHtml = bodyContainer.length ? bodyContainer.html() : $('article').first().html() || '';
  const paragraphs = htmlToCleanParagraphs(bodyHtml).filter(
    (p) => !/^por\s+redacción de la nueva/i.test(p) && !/^redacción de la nueva\.?$/i.test(p) && !/@lanueva\.com$/i.test(p)
  );

  // Include copete/bajada at the top if not already duplicated in the first paragraph
  if (copete && (!paragraphs[0] || !paragraphs[0].toLowerCase().includes(copete.slice(0, 40).toLowerCase()))) {
    paragraphs.unshift(copete);
  }

  return {
    title,
    link: url,
    pubDate,
    image,
    author: portalName,
    contentText: paragraphsToPlainText(paragraphs),
    excerpt: copete || paragraphs[0] || '',
  };
}

async function scrapeLaNueva(portal, portalCache) {
  const html = await fetchText(portal.url);
  const $ = cheerio.load(html);

  const urls = [];
  $('a[href*="/nota/"]').each((_, el) => {
    const full = normalizeUrl($(el).attr('href'), portal.url);
    if (full && /\/nota\/\d{4}-\d{1,2}-\d{1,2}-/.test(full) && !urls.includes(full)) {
      urls.push(full);
    }
  });

  const targetUrls = urls.slice(0, MAX_ITEMS_PER_FEED);
  const items = [];

  for (const url of targetUrls) {
    const cached = portalCache[url];
    if (cached && cached.contentText && cached.contentText.length > 80 && cached.image) {
      items.push({ ...cached, author: portal.name });
      continue;
    }
    try {
      const article = await scrapeLaNuevaArticle(url, portal.name);
      if (article.title) items.push(article);
    } catch (err) {
      console.warn(`  [La Nueva] Failed article ${url}: ${err.message}`);
      if (cached) items.push({ ...cached, author: portal.name });
    }
  }

  return items;
}

async function scrapeCanalSieteArticle(url, fallbackMeta, portalName) {
  const html = await fetchText(url);
  const $ = cheerio.load(html);

  const title = (
    $('meta[property="og:title"]').attr('content') ||
    fallbackMeta.title ||
    $('h1').first().text()
  )
    .replace(/\s*[-|]\s*Canal Siete.*$/i, '')
    .trim();

  const image = normalizeUrl($('meta[property="og:image"]').attr('content') || '', url);
  const pubDate = toValidIsoDate(
    $('meta[property="article:published_time"]').attr('content') || fallbackMeta.pubDate
  );

  const bodyEl =
    $('.elementor-widget-theme-post-content').first().length
      ? $('.elementor-widget-theme-post-content').first()
      : $('.entry-content').first().length
        ? $('.entry-content').first()
        : $('article').first();
  let paragraphs = htmlToCleanParagraphs(bodyEl.html() || '');
  if (paragraphs.length === 0 && fallbackMeta.contentEncoded) {
    paragraphs = htmlToCleanParagraphs(fallbackMeta.contentEncoded);
  }

  return {
    title,
    link: url,
    pubDate,
    image,
    author: portalName,
    contentText: paragraphsToPlainText(paragraphs),
    excerpt: $('meta[property="og:description"]').attr('content') || paragraphs[0] || '',
  };
}

async function scrapeCanalSiete(portal, portalCache) {
  const xml = await fetchText(portal.feedUrl);
  const $ = cheerio.load(xml, { xmlMode: true });

  const feedEntries = [];
  $('item').each((_, el) => {
    const $item = $(el);
    const link = $item.find('link').first().text().trim();
    const title = decodeHtmlText($item.find('title').first().text());
    const pubDate = $item.find('pubDate').first().text().trim();
    const contentEncoded = $item.find('content\\:encoded').first().text();
    if (link) {
      feedEntries.push({ link, title, pubDate, contentEncoded });
    }
  });

  const target = feedEntries.slice(0, MAX_ITEMS_PER_FEED);
  const items = [];

  for (const entry of target) {
    const cached = portalCache[entry.link];
    if (cached && cached.contentText && cached.contentText.length > 80 && cached.image) {
      items.push({ ...cached, author: portal.name });
      continue;
    }
    try {
      const article = await scrapeCanalSieteArticle(entry.link, entry, portal.name);
      if (article.title) items.push(article);
    } catch (err) {
      console.warn(`  [Canal Siete] Failed article ${entry.link}: ${err.message}`);
      if (cached) {
        items.push({ ...cached, author: portal.name });
      } else {
        const paragraphs = htmlToCleanParagraphs(entry.contentEncoded);
        items.push({
          title: entry.title,
          link: entry.link,
          pubDate: toValidIsoDate(entry.pubDate),
          image: '',
          author: portal.name,
          contentText: paragraphsToPlainText(paragraphs),
          excerpt: paragraphs[0] || '',
        });
      }
    }
  }

  return items;
}

export async function scrapePortal(portal, portalCache = {}) {
  switch (portal.type) {
    case 'wp-api':
      return scrapeWordPressApi(portal, portalCache);
    case 'bhinfo':
      return scrapeBHInfo(portal, portalCache);
    case 'lanueva':
      return scrapeLaNueva(portal, portalCache);
    case 'canalsiete':
      return scrapeCanalSiete(portal, portalCache);
    default:
      throw new Error(`Unknown portal type: ${portal.type}`);
  }
}
