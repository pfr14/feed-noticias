import {
  escapeXml,
  guessImageMimeType,
  toRfc822Date,
  wrapCdata,
} from './utils.mjs';

/**
 * Generates an RSS 2.0 XML document 100% compatible with Make's rss:TriggerNewArticle module.
 * - {{1.title}}             <- <title>
 * - {{1.url}}               <- <link>
 * - {{1.author}}            <- <dc:creator>
 * - {{1.description}}       <- <content:encoded> / <description> (full clean article text)
 * - {{1.summary}}           <- <description> (full clean article text)
 * - {{1.enclosures[].url}}  <- <enclosure url="..." type="..." length="0" />
 * - {{1.rssFields.media:content.props.url}} <- <media:content url="..." medium="image" />
 */
export function buildRssXml({ title, link, description, selfUrl, items }) {
  const nowRfc822 = new Date().toUTCString();

  const sortedItems = [...items].sort(
    (a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime()
  );

  const itemsXml = sortedItems
    .map((item) => {
      const mimeType = guessImageMimeType(item.image);
      const imageTags = item.image
        ? `      <enclosure url="${escapeXml(item.image)}" length="0" type="${mimeType}"/>\n      <media:content url="${escapeXml(item.image)}" medium="image" type="${mimeType}"/>`
        : '';

      const fullText = item.contentText || item.excerpt || item.title;

      return [
        '    <item>',
        `      <title>${wrapCdata(item.title)}</title>`,
        `      <link>${escapeXml(item.link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(item.link)}</guid>`,
        `      <pubDate>${toRfc822Date(item.pubDate)}</pubDate>`,
        `      <dc:creator>${wrapCdata(item.author)}</dc:creator>`,
        `      <description>${wrapCdata(fullText)}</description>`,
        `      <content:encoded>${wrapCdata(fullText)}</content:encoded>`,
        imageTags,
        '    </item>',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');

  const atomSelfTag = selfUrl
    ? `    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml"/>\n`
    : '';

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:media="http://search.yahoo.com/mrss/"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${wrapCdata(title)}</title>
    <link>${escapeXml(link)}</link>
${atomSelfTag}    <description>${wrapCdata(description)}</description>
    <language>es-AR</language>
    <lastBuildDate>${nowRfc822}</lastBuildDate>
    <generator>Mini RSS.app - Portal Bahiense</generator>
${itemsXml}
  </channel>
</rss>
`;
}

/**
 * Generates a clean visual HTML dashboard for GitHub Pages with one-click copy buttons for Make.
 */
export function buildIndexHtml({ results, combinedCount, updatedAt }) {
  const formattedTime = new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(updatedAt);

  const rowsHtml = results
    .map((r) => {
      const statusBadge =
        r.status === 'ok'
          ? '<span class="badge ok">OK</span>'
          : `<span class="badge warn" title="${escapeXml(r.errorNote || '')}">Cache</span>${r.errorNote ? `<br><small style="color:#f59e0b">${escapeXml(r.errorNote.slice(0, 60))}</small>` : ''}`;
      const latestTitle = r.latestTitle ? escapeXml(r.latestTitle) : 'Sin artículos';
      return `      <tr>
        <td><strong>${escapeXml(r.name)}</strong><br><small><a href="${escapeXml(r.url)}" target="_blank" rel="noopener">${escapeXml(r.url)}</a></small></td>
        <td>${statusBadge}</td>
        <td>${r.count} notas</td>
        <td class="latest">${latestTitle}</td>
        <td class="actions">
          <a class="btn" href="./${escapeXml(r.slug)}.xml" target="_blank">Ver XML</a>
          <button class="btn copy" data-file="${escapeXml(r.slug)}.xml">Copiar URL</button>
        </td>
      </tr>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Feeds RSS Locales — Mini RSS.app</title>
  <style>
    :root { color-scheme: dark; --bg: #0f172a; --card: #1e293b; --border: #334155; --text: #f1f5f9; --muted: #94a3b8; --accent: #38bdf8; --ok: #22c55e; --warn: #f59e0b; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: var(--bg); color: var(--text); padding: 2rem 1rem; }
    .wrap { max-width: 1080px; margin: 0 auto; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.5rem; }
    h1 { margin: 0; font-size: 1.6rem; }
    .meta { color: var(--muted); font-size: 0.9rem; }
    .card { background: var(--card); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; margin-bottom: 1.25rem; }
    .combined { padding: 1rem 1.25rem; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 1rem; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 0.85rem 1rem; text-align: left; border-bottom: 1px solid var(--border); vertical-align: middle; }
    th { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
    tr:last-child td { border-bottom: none; }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    small a { color: var(--muted); font-size: 0.78rem; }
    .latest { max-width: 320px; font-size: 0.88rem; color: #cbd5e1; }
    .badge { display: inline-block; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .badge.ok { background: rgba(34, 197, 94, 0.16); color: var(--ok); }
    .badge.warn { background: rgba(245, 158, 11, 0.16); color: var(--warn); }
    .actions { white-space: nowrap; display: flex; gap: 0.5rem; }
    .btn { display: inline-block; padding: 0.4rem 0.75rem; border-radius: 8px; border: 1px solid var(--border); background: #0f172a; color: var(--text); font-size: 0.82rem; cursor: pointer; }
    .btn:hover { border-color: var(--accent); text-decoration: none; }
    .btn.copy { background: #0284c7; border-color: #0284c7; color: #fff; font-weight: 600; }
    .btn.copy:hover { background: #0369a1; }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>Feeds RSS Locales (Mini RSS.app)</h1>
        <div class="meta">Actualizado automáticamente cada 30 min · Última corrida: <strong>${escapeXml(formattedTime)} (ARG)</strong></div>
      </div>
    </header>

    <div class="card combined">
      <div>
        <strong>Feed combinado (todos los medios)</strong>
        <div class="meta">${combinedCount} noticias recientes con título, fecha, imagen destacada y texto completo</div>
      </div>
      <div class="actions">
        <a class="btn" href="./feed.xml" target="_blank">Ver feed.xml</a>
        <button class="btn copy" data-file="feed.xml">Copiar URL para Make</button>
      </div>
    </div>

    <div class="card">
      <table>
        <thead>
          <tr>
            <th>Medio</th>
            <th>Estado</th>
            <th>Items</th>
            <th>Última noticia</th>
            <th>Feed RSS</th>
          </tr>
        </thead>
        <tbody>
${rowsHtml}
        </tbody>
      </table>
    </div>
  </div>
  <script>
    document.querySelectorAll('button.copy').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const url = new URL(btn.dataset.file, window.location.href).href;
        await navigator.clipboard.writeText(url);
        const orig = btn.textContent;
        btn.textContent = '¡Copiada!';
        setTimeout(() => (btn.textContent = orig), 1500);
      });
    });
  </script>
</body>
</html>
`;
}
