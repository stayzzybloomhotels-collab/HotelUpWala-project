import { describe, expect, it } from 'vitest';
import { hotelSeo, pageSeo, seoHtmlTags } from './hotelSeo.js';

const hotel = {
  slug: 'blue-lake-retreat-udaipur',
  hotelName: 'Blue Lake Retreat',
  description: 'A lakeside stay with rooms overlooking the water.',
  city: 'Udaipur',
  state: 'Rajasthan',
  country: 'India',
  postalCode: '313001',
  address: { line1: '12 Lake Road', locality: 'City Centre' },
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

describe('hotel SEO metadata', () => {
  it('builds unique canonical metadata and factual Hotel structured data', () => {
    const seo = hotelSeo(hotel);
    const second = hotelSeo({ ...hotel, slug: 'blue-lake-retreat-jaipur' });
    expect(seo.title).not.toBe(second.title);
    expect(seo.canonical).toBe('https://www.hotelupwala.com/hotels/blue-lake-retreat-udaipur');
    expect(seo.description).toContain(hotel.description);
    expect(seo.image).toBe(hotel.images[0].url);
    expect(seo.jsonLd).toMatchObject({
      '@type': 'Hotel',
      name: hotel.hotelName,
      url: seo.canonical,
      address: {
        '@type': 'PostalAddress',
        addressLocality: hotel.city,
        addressRegion: hotel.state,
        postalCode: hotel.postalCode,
      },
      geo: { latitude: hotel.latitude, longitude: hotel.longitude },
      aggregateRating: { ratingValue: hotel.averageRating, reviewCount: hotel.totalReviews },
    });
    expect(seoHtmlTags(seo)).toContain('property="og:title"');
    expect(seoHtmlTags(seo)).toContain('name="twitter:card"');
    expect(seoHtmlTags(seo)).toContain('type="application/ld+json"');
  });

  it('canonicalizes city pages and marks filtered listings noindex', () => {
    const city = pageSeo('/hotels', '?city=udaipur', 'Udaipur, Rajasthan');
    const filtered = pageSeo('/hotels', '?city=udaipur&checkIn=2026-12-24');
    expect(city.title).toContain('Udaipur, Rajasthan');
    expect(city.canonical).toBe('https://www.hotelupwala.com/hotels?city=udaipur');
    expect(city.robots).toBe('index,follow');
    expect(filtered.canonical).toBe('https://www.hotelupwala.com/hotels');
    expect(filtered.robots).toBe('noindex,follow');
  });
});
