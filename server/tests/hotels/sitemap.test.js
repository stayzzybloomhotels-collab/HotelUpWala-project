import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../../src/app.js';
import Hotel from '../../src/models/Hotel.js';
import { buildSitemapXml } from '../../src/modules/hotels/services/sitemap.service.js';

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
});
