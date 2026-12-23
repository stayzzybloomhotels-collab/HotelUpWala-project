import { fetchPublicApi, isVendorPortalRequest } from '../serverless/seo.js';

export default async function sitemap(req, res) {
  if (isVendorPortalRequest(req)) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Not Found');
    return;
  }
  try {
    const upstream = await fetchPublicApi('/sitemap.xml');
    const body = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', upstream.headers.get('cache-control') || 'public, max-age=60');
    res.end(body);
  } catch (error) {
    console.error('[seo] Sitemap API proxy failed', error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Sitemap is temporarily unavailable.');
  }
}
