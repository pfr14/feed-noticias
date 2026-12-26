export const MAX_ITEMS_PER_FEED = 15;
export const MAX_CACHE_PER_PORTAL = 50;

export const PORTALS = [
  {
    name: 'BVC Noticias',
    slug: 'bvc-noticias',
    url: 'https://bvcnoticias.com.ar/category/noticias/',
    type: 'wp-api',
    wpApiBase: 'https://bvcnoticias.com.ar/wp-json/wp/v2',
    categoryId: 1,
    categorySlug: 'noticias',
  },
  {
    name: 'BHInfo',
    slug: 'bhinfo',
    url: 'https://www.bhinfo.com.ar/mas-noticias/1_Actualidad',
    type: 'bhinfo',
  },
  {
    name: 'La Nueva',
    slug: 'la-nueva',
    url: 'https://www.lanueva.com/seccion/la-ciudad',
    type: 'lanueva',
  },
  {
    name: 'Frente a Cano',
    slug: 'frente-a-cano',
    url: 'https://frenteacano.com.ar/noticias/locales/',
    type: 'wp-api',
    wpApiBase: 'https://frenteacano.com.ar/wp-json/wp/v2',
    categoryId: 2,
    categorySlug: 'locales',
  },
  {
    name: 'Monte Hermoso',
    slug: 'monte-hermoso',
    url: 'https://montehermoso.gov.ar/sitio/noticias/',
    type: 'wp-api',
    wpApiBase: 'https://montehermoso.gov.ar/sitio/wp-json/wp/v2',
  },
  {
    name: 'Canal Siete',
    slug: 'canal-siete',
    url: 'https://www.canalsiete.com.ar/category/c7-bahia/',
    feedUrl: 'https://www.canalsiete.com.ar/category/c7-bahia/feed/',
    type: 'canalsiete',
  },
  {
    name: 'La Brújula 24',
    slug: 'la-brujula-24',
    url: 'https://www.labrujula24.com/',
    feedUrl: 'https://www.labrujula24.com/feed/',
    bodySelector: '#mvp-content-main',
    type: 'wp-api',
    wpApiBase: 'https://www.labrujula24.com/wp-json/wp/v2',
  },
  {
    name: 'Noticias Radio Reflejos',
    slug: 'tornquist',
    url: 'https://www.noticiasradioreflejos.com.ar/2021/category/municipales/',
    type: 'wp-api',
    wpApiBase: 'https://www.noticiasradioreflejos.com.ar/2021/wp-json/wp/v2',
    categoryId: 28,
    categorySlug: 'municipales',
  },
];
