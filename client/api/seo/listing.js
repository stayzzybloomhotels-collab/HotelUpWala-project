import { pageSeo } from '../../src/seo/hotelSeo.js';
import {
  fetchPublicApi,
  getCitySeo,
  renderSeoHtml,
  escapeSeoHtml,
  isVendorPortalRequest,
} from '../../serverless/seo.js';

function hotelListMarkup(hotels, heading, description) {
  const items = (hotels || []).filter((hotel) => hotel?.slug && hotel?.hotelName).map((hotel) => {
    const name = escapeSeoHtml(hotel.hotelName);
    const url = `/hotels/${encodeURIComponent(hotel.slug)}`;
    const location = [hotel.city, hotel.state].filter(Boolean).map(escapeSeoHtml).join(', ');
    const image = (() => {
      if (typeof hotel.image !== 'string' || !hotel.image.trim()) return '';
      try {
        const parsed = new URL(hotel.image, 'https://www.hotelupwala.com');
        return ['http:', 'https:'].includes(parsed.protocol) ? parsed.href : '';
      } catch {
        return '';
      }
    })();
    return `<li><article>${image ? `<img src="${escapeSeoHtml(image)}" alt="${name}">` : ''}<h2><a href="${url}">${name}</a></h2>${location ? `<p>${location}</p>` : ''}</article></li>`;
  });
  return `<main><h1>${escapeSeoHtml(heading)}</h1><p>${escapeSeoHtml(description)}</p><ul>${items.join('')}</ul></main>`;
}

export default async function listingPage(req, res) {
  if (isVendorPortalRequest(req)) {
    res.statusCode = 404;
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.end('Not Found');
    return;
  }
  const city = Array.isArray(req.query.city) ? req.query.city[0] : req.query.city;
  if (!city) {
    try {
      const upstream = await fetchPublicApi('/hotels?page=1&limit=10');
      if (!upstream.ok) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('Hotel listing is temporarily unavailable.');
        return;
      }
      const payload = await upstream.json();
      await renderSeoHtml(
        res,
        pageSeo('/hotels'),
        200,
        hotelListMarkup(
          payload?.data,
          'Explore hotels across India',
          'Browse publicly listed hotels and stays on HotelUpWala.',
        ),
      );
    } catch (error) {
      console.error('[seo] Hotel listing rendering failed', error);
      res.statusCode = 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Hotel listing is temporarily unavailable.');
    }
    return;
  }
  try {
    const upstream = await fetchPublicApi('/public/home');
    if (!upstream.ok) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('Hotel listing is temporarily unavailable.');
      return;
    }
    const payload = await upstream.json();
    const location = payload?.data?.locations?.find(
      (item) => item.key?.toLowerCase() === city.toLowerCase(),
    );
    if (!location) {
      const seo = getCitySeo(city);
      seo.robots = 'noindex,follow';
      seo.canonical = 'https://www.hotelupwala.com/hotels';
      await renderSeoHtml(res, seo);
      return;
    }
    const hotelsResponse = await fetchPublicApi(`/hotels?city=${encodeURIComponent(city)}&page=1&limit=10`);
    if (!hotelsResponse.ok) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('City hotel listing is temporarily unavailable.');
      return;
    }
    const hotelsPayload = await hotelsResponse.json();
    await renderSeoHtml(
      res,
      getCitySeo(city, location.name),
      200,
      hotelListMarkup(
        hotelsPayload?.data,
        `Hotels in ${location.name}`,
        `Browse publicly listed hotels and stays in ${location.name} on HotelUpWala.`,
      ),
    );
  } catch (error) {
    console.error('[seo] City listing rendering failed', error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.end('Hotel listing is temporarily unavailable.');
  }
}
