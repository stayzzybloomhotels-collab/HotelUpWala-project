import { fetchPublicApi, isVendorPortalRequest } from '../serverless/seo.js';

export default async function robots(req, res) {
  if (isVendorPortalRequest(req)) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.end('User-agent: *\nDisallow: /\n');
    return;
  }
  try {
    const upstream = await fetchPublicApi('/robots.txt');
    const body = await upstream.text();
    res.statusCode = upstream.status;
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', upstream.headers.get('cache-control') || 'public, max-age=3600');
    res.end(body);
  } catch (error) {
    console.error('[seo] Robots API proxy failed', error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Robots rules are temporarily unavailable.');
  }
}
