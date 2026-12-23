import { hotelSeo, hotelNotFoundSeo } from '../../../src/seo/hotelSeo.js';
import { fetchPublicApi, renderSeoHtml, escapeSeoHtml, isVendorPortalRequest } from '../../../serverless/seo.js';

const hotelSummary = (hotel) => {
  const place = [hotel.address?.line1, hotel.address?.locality, hotel.city, hotel.state]
    .filter((part) => typeof part === 'string' && part.trim())
    .map(escapeSeoHtml)
    .join(', ');
  const description = typeof hotel.description === 'string' ? hotel.description.trim() : '';
  const images = hotel.images || [];
  const image = (images.find((item) => item?.isPrimary && item.url) || images.find((item) => item?.url))?.url;
  const safeImage = (() => {
    if (typeof image !== 'string' || !image.trim()) return '';
    try {
      const url = new URL(image, 'https://www.hotelupwala.com');
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch {
      return '';
    }
  })();
  return `<main><article><h1>${escapeSeoHtml(hotel.hotelName)}</h1>${place ? `<p>${place}</p>` : ''}${description ? `<p>${escapeSeoHtml(description)}</p>` : ''}${safeImage ? `<img src="${escapeSeoHtml(safeImage)}" alt="${escapeSeoHtml(hotel.hotelName)}">` : ''}</article></main>`;
};

export default async function hotelPage(req, res) {
  if (isVendorPortalRequest(req)) {
    res.statusCode = 404;
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end('Not Found');
    return;
  }
  const slug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  if (!slug) {
    res.statusCode = 404;
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end('Hotel not found.');
    return;
  }
  try {
    const upstream = await fetchPublicApi(`/hotels/${encodeURIComponent(slug)}`);
    if (upstream.status === 404) {
      await renderSeoHtml(
        res,
        hotelNotFoundSeo(slug),
        404,
        '<main><h1>Hotel not found</h1><p>This hotel is not available on HotelUpWala.</p></main>',
      );
      return;
    }
    if (!upstream.ok) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Hotel page is temporarily unavailable.');
      return;
    }
    const payload = await upstream.json();
    const hotel = payload?.data;
    if (!hotel?.slug || !hotel?.hotelName) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Hotel data is incomplete.');
      return;
    }
    await renderSeoHtml(res, hotelSeo(hotel), 200, hotelSummary(hotel));
  } catch (error) {
    console.error('[seo] Hotel metadata rendering failed', error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Hotel page is temporarily unavailable.');
  }
}
