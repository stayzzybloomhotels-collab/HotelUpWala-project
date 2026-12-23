export const SITE_ORIGIN = 'https://www.hotelupwala.com';

const PUBLIC_PAGES = [
  '/',
  '/hotels',
  '/about',
  '/contact',
  '/faq',
  '/offers',
  '/privacy-policy',
  '/terms-conditions',
  '/cancellation-policy',
];

const xmlEscape = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;');

export function buildSitemapXml({ hotels = [], cities = [] }) {
  const entries = [
    ...PUBLIC_PAGES.map((path) => ({ url: `${SITE_ORIGIN}${path}` })),
    ...cities
      .filter((city) => city?.key && city.hotelCount > 0)
      .map((city) => ({
        url: `${SITE_ORIGIN}/hotels?city=${encodeURIComponent(String(city.key).toLowerCase())}`,
        lastmod: city.lastmod,
      })),
    ...hotels
      .filter((hotel) => hotel?.slug)
      .map((hotel) => ({
        url: `${SITE_ORIGIN}/hotels/${encodeURIComponent(hotel.slug)}`,
        lastmod: hotel.updatedAt,
      })),
  ];
  const urls = entries.map(({ url, lastmod }) => [
    '<url>',
    `<loc>${xmlEscape(url)}</loc>`,
    ...(lastmod && !Number.isNaN(new Date(lastmod).getTime())
      ? [`<lastmod>${new Date(lastmod).toISOString()}</lastmod>`]
      : []),
    '</url>',
  ].join('')).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
}
