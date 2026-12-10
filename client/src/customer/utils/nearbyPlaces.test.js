import { describe, expect, it } from 'vitest';
import { haversineKm, categoryForTags, formatDistance, normalizeNearbyElements } from './nearbyPlaces.js';

describe('nearby places utilities', () => {
  it('calculates Haversine distance and applies a strict boundary', () => {
    const hotel = { latitude: 28.6139, longitude: 77.2090 };
    expect(haversineKm(hotel, hotel)).toBe(0);
    expect(haversineKm(hotel, { latitude: 28.6139, longitude: 77.2990 })).toBeLessThan(10);
  });

  it('maps Overpass tags into customer categories', () => {
    expect(categoryForTags({ office: 'company' })).toBe('business');
    expect(categoryForTags({ amenity: 'exhibition_centre' })).toBe('events');
    expect(categoryForTags({ shop: 'supermarket' })).toBe('shopping');
    expect(categoryForTags({ railway: 'station' })).toBe('transport');
    expect(categoryForTags({ amenity: 'hospital' })).toBe('hospitals');
    expect(categoryForTags({ amenity: 'college' })).toBe('education');
    expect(categoryForTags({ tourism: 'museum' })).toBe('attractions');
  });

  it('formats approximate distances for readable cards', () => {
    expect(formatDistance(0.45)).toBe('450 m');
    expect(formatDistance(1.2)).toBe('1.2 km');
  });

  it('omits unnamed, malformed, and out-of-range provider records', () => {
    const places = normalizeNearbyElements([
      { type: 'node', id: 1, lat: 28.614, lon: 77.209, tags: { amenity: 'hospital' } },
      { type: 'node', id: 2, lat: 28.615, lon: 77.209, tags: { name: '  ' } },
      { type: 'node', id: 3, lat: 91, lon: 77.209, tags: { name: 'Invalid coordinates' } },
      { type: 'node', lat: 28.614, lon: 77.209, tags: { name: 'Missing provider id' } },
      { type: 'node', id: '', lat: 28.614, lon: 77.209, tags: { name: 'Empty provider id' } },
      { type: 'node', id: 4, center: { lat: 28.614, lon: 77.21 }, tags: { 'name:en': '  City Hospital  ' } },
    ], 28.6139, 77.209);
    expect(places).toHaveLength(1);
    expect(places[0]).toMatchObject({ id: 'node-4', name: 'City Hospital', category: 'attractions' });
    expect(places[0].distance).toBeGreaterThan(0);
  });

  it('maps only verified HTTPS, Commons file, and exact Wikidata image references', () => {
    expect(extractNearbyImageRefs({
      image: 'https://commons.wikimedia.org/wiki/Special:Redirect/file/Place.jpg',
      wikimedia_commons: 'File:Place hall.jpg',
      wikidata: 'q42',
    })).toMatchObject({
      wikidata: 'Q42',
      commons: {
        attributionUrl: 'https://commons.wikimedia.org/wiki/File:Place_hall.jpg',
      },
    });
    expect(extractNearbyImageRefs({ image: 'http://example.com/place.jpg', wikidata: 'Place name' })).toEqual({});
    expect(extractCommonsFileName('Category:Places')).toBe('');
  });

  it('extracts P18 values and creates Commons thumbnail attribution helpers', () => {
    const resolved = extractP18Claims({
      entities: {
        Q42: {
          claims: {
            P18: [{ mainsnak: { datavalue: { value: 'Douglas Adams.jpg' } } }],
          },
        },
      },
    });
    expect(resolved.Q42.url).toContain('Special:Redirect/file/Douglas_Adams.jpg');
    expect(resolved.Q42.attributionUrl).toContain('File:Douglas_Adams.jpg');
  });
});
