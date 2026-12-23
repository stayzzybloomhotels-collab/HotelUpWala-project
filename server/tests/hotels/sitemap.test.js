import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import Hotel from '../../src/models/Hotel.js';
import { buildSitemapXml } from '../../src/modules/hotels/services/sitemap.service.js';
import { hotelSeoMetadata, prerenderHtml } from '../../src/modules/hotels/services/seo.service.js';

describe('dynamic sitemap XML', () => {
  it('uses the existing public hotel filter and exposes crawler rules over HTTP', async () => {
    expect(Hotel.publicFilter()).toEqual({
      approvalStatus: 'approved',
      isActive: true,
      vendorActive: true,
      publiclyVisible: { $ne: false },
      deletedAt: null,
    });

    const response = await request(app).get('/api/v1/robots.txt');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('Disallow: /admin/');
    expect(response.text).toContain('Sitemap: https://www.hotelupwala.com/sitemap.xml');
  });

  it('emits public website, published city and hotel URLs with valid XML fields', () => {
    const xml = buildSitemapXml({
      cities: [
        { key: 'udaipur', hotelCount: 2, lastmod: '2026-12-20T10:00:00.000Z' },
        { key: 'empty-city', hotelCount: 0 },
      ],
      hotels: [
        { slug: 'blue-lake-retreat', updatedAt: '2026-12-21T10:00:00.000Z' },
        { slug: 'unsafe & stay' },
        {},
      ],
    });

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml.match(/<url>/g)).toHaveLength(12);
    expect(xml).toContain('<loc>https://www.hotelupwala.com/</loc>');
    expect(xml).toContain('<loc>https://www.hotelupwala.com/hotels?city=udaipur</loc>');
    expect(xml).toContain('<loc>https://www.hotelupwala.com/hotels/blue-lake-retreat</loc>');
    expect(xml).toContain('/hotels/unsafe%20%26%20stay</loc>');
    expect(xml).not.toContain('empty-city');
    expect(xml).toContain('<lastmod>2026-12-21T10:00:00.000Z</lastmod>');
    expect(xml.endsWith('</urlset>')).toBe(true);
  });

  it('creates unique server-rendered metadata and factual Hotel JSON-LD', () => {
    const hotel = {
      slug: 'blue-lake-retreat',
      hotelName: 'Blue Lake Retreat',
      description: 'A lakeside stay.',
      city: 'Udaipur',
      state: 'Rajasthan',
      country: 'India',
      postalCode: '313001',
      address: { line1: '12 Lake Road' },
      latitude: 24.5854,
      longitude: 73.7125,
      starRating: 4,
      averageRating: 8.6,
      totalReviews: 12,
      startingPrice: 4200,
      images: [{ url: 'https://images.example.test/hotel.jpg' }],
      amenities: [{ name: 'Wi-Fi' }],
      facilities: ['Restaurant'],
    };
    const seo = hotelSeoMetadata(hotel);
    const html = prerenderHtml({ ...seo, heading: hotel.hotelName, body: hotel.description });
    expect(seo.canonical).toBe('https://www.hotelupwala.com/hotels/blue-lake-retreat');
    expect(seo.title).toContain('Blue Lake Retreat');
    expect(seo.description).toContain('A lakeside stay.');
    expect(seo.jsonLd['@type']).toBe('Hotel');
    expect(seo.jsonLd.aggregateRating.reviewCount).toBe(12);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('name="twitter:card"');
    expect(html).toContain('application/ld+json');
  });
});
