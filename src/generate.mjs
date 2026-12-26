import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_CACHE_PER_PORTAL, MAX_ITEMS_PER_FEED, PORTALS } from './portals.mjs';
import { scrapePortal } from './scrapers.mjs';
import { buildIndexHtml, buildRssXml } from './rss.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CACHE_PATH = path.join(DATA_DIR, 'cache.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const SITE_BASE_URL = (process.env.PAGES_BASE_URL || '').replace(/\/+$/, '');

async function loadCache() {
  try {
    const raw = await fs.readFile(CACHE_PATH, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

async function saveCache(cache) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8');
}

function prunePortalCache(portalCache) {
  const entries = Object.entries(portalCache).sort(
    ([, a], [, b]) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime()
  );
  return Object.fromEntries(entries.slice(0, MAX_CACHE_PER_PORTAL));
}

async function main() {
  const startedAt = new Date();
  console.log(`[RSS Generator] Starting run at ${startedAt.toISOString()}`);

  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  const cache = await loadCache();
  const nextCache = {};
  const allItems = [];
  const results = [];

  for (const portal of PORTALS) {
    const portalCache = cache[portal.slug] || {};
    let items = [];
    let status = 'ok';
    let errorNote = '';

    try {
      console.log(`-> Fetching ${portal.name} (${portal.type})...`);
      items = await scrapePortal(portal, portalCache);

      if (items.length === 0) {
        throw new Error('Zero items returned');
      }

      // Update portal cache with freshly scraped items
      const mergedCache = { ...portalCache };
      for (const item of items) {
        mergedCache[item.link] = item;
      }
      nextCache[portal.slug] = prunePortalCache(mergedCache);

      const avgLen = Math.round(
        items.reduce((sum, it) => sum + (it.contentText?.length || 0), 0) / items.length
      );
      const withImg = items.filter((it) => Boolean(it.image)).length;
      console.log(
        `   OK: ${items.length} items | images: ${withImg}/${items.length} | avg text: ${avgLen} chars`
      );
    } catch (err) {
      status = 'cache';
      errorNote = err.message;
      console.error(`   ERROR scraping ${portal.name}: ${err.message}`);
      // Fall back to cached items so Make never gets an empty/broken XML
      nextCache[portal.slug] = portalCache;
      items = Object.values(portalCache)
        .sort((a, b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime())
        .slice(0, MAX_ITEMS_PER_FEED);
      console.log(`   Fallback: using ${items.length} cached items`);
    }

    const selfUrl = SITE_BASE_URL ? `${SITE_BASE_URL}/${portal.slug}.xml` : '';
    const xml = buildRssXml({
      title: `${portal.name} — Noticias Locales`,
      link: portal.url,
      description: `Feed RSS con texto completo e imagen destacada de ${portal.name}`,
      selfUrl,
      items,
    });

    await fs.writeFile(path.join(PUBLIC_DIR, `${portal.slug}.xml`), xml, 'utf8');

    const sorted = [...items].sort(
      (a, b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime()
    );
    results.push({
      name: portal.name,
      slug: portal.slug,
      url: portal.url,
      status,
      errorNote,
      count: items.length,
      latestTitle: sorted[0]?.title || '',
    });

    allItems.push(...items);
  }

  // Build combined feed.xml (top 50 newest across all 8 portals)
  const combinedItems = allItems
    .sort((a, b) => new Date(b.pubDate || 0).getTime() - new Date(a.pubDate || 0).getTime())
    .slice(0, 50);

  const combinedXml = buildRssXml({
    title: 'Medios Locales — Feed Combinado',
    link: SITE_BASE_URL || 'https://portalbahiense.com.ar',
    description: 'Feed RSS combinado con texto completo e imagen destacada de los 8 medios locales',
    selfUrl: SITE_BASE_URL ? `${SITE_BASE_URL}/feed.xml` : '',
    items: combinedItems,
  });
  await fs.writeFile(path.join(PUBLIC_DIR, 'feed.xml'), combinedXml, 'utf8');

  // Build GitHub Pages index.html dashboard
  const indexHtml = buildIndexHtml({
    results,
    combinedCount: combinedItems.length,
    updatedAt: startedAt,
  });
  await fs.writeFile(path.join(PUBLIC_DIR, 'index.html'), indexHtml, 'utf8');

  // Add .nojekyll so GitHub Pages serves everything cleanly
  await fs.writeFile(path.join(PUBLIC_DIR, '.nojekyll'), '', 'utf8');

  await saveCache(nextCache);

  const elapsed = ((Date.now() - startedAt.getTime()) / 1000).toFixed(1);
  console.log(`\n[RSS Generator] Finished in ${elapsed}s. Generated ${results.length + 1} XML feeds in public/.`);
}

main().catch((err) => {
  console.error('[RSS Generator] Fatal error:', err);
  process.exit(1);
});
