export const SEO_SITE_ORIGIN = 'https://www.hotelupwala.com';

const escapeHtml = (value) => String(value || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const text = (value) => (typeof value === 'string' ? value.trim() : '');

export function absoluteImageUrl(value) {
  if (!value) return '';
  try {
    const url = new URL(value, SEO_SITE_ORIGIN);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

export function hotelSeoMetadata(hotel) {
  const slug = text(hotel.slug);
  const canonical = `${SEO_SITE_ORIGIN}/hotels/${encodeURIComponent(slug)}`;
  const location = [hotel.city, hotel.state].map(text).filter(Boolean).join(', ');
  const title = `${text(hotel.hotelName)} in ${location} | HotelUpWala`;
  const descriptionSource = text(hotel.description).replace(/\s+/g, ' ');
  const excerpt = descriptionSource.length > 115
    ? `${descriptionSource.slice(0, 115).replace(/\s+\S*$/, '')}...`
    : descriptionSource;
  const description = `${excerpt ? `${excerpt} ` : ''}Explore ${text(hotel.hotelName)}${location ? ` in ${location}` : ''} on HotelUpWala.`;
  const images = (hotel.images || [])
    .map((image) => absoluteImageUrl(typeof image === 'string' ? image : image?.url))
    .filter(Boolean);
  const address = hotel.address || {};
  const addressParts = [address.line1, address.line2, address.locality].map(text).filter(Boolean);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Hotel',
    name: text(hotel.hotelName),
    url: canonical,
    address: {
      '@type': 'PostalAddress',
      ...(addressParts.length ? { streetAddress: addressParts.join(', ') } : {}),
      ...(text(hotel.city) ? { addressLocality: hotel.city } : {}),
      ...(text(hotel.state) ? { addressRegion: hotel.state } : {}),
      ...(text(hotel.postalCode) ? { postalCode: hotel.postalCode } : {}),
      ...(text(hotel.country) ? { addressCountry: hotel.country } : {}),
    },
  };
  if (hotel.description) jsonLd.description = text(hotel.description);
  if (images.length) jsonLd.image = [...new Set(images)];
  if (Number.isFinite(hotel.latitude) && Number.isFinite(hotel.longitude)) {
    jsonLd.geo = { '@type': 'GeoCoordinates', latitude: hotel.latitude, longitude: hotel.longitude };
  }
  if (Number.isFinite(hotel.starRating) && hotel.starRating > 0) {
    jsonLd.starRating = { '@type': 'Rating', ratingValue: hotel.starRating, bestRating: 5 };
  }
  if (Number(hotel.totalReviews) > 0 && Number(hotel.averageRating) > 0) {
    jsonLd.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(hotel.averageRating),
      reviewCount: Number(hotel.totalReviews),
      bestRating: 10,
      worstRating: 0,
    };
  }
  if (Number(hotel.startingPrice) > 0) jsonLd.priceRange = `INR ${Number(hotel.startingPrice)} per night`;
  const amenities = [...new Set([
    ...(hotel.amenities || []).map((item) => (typeof item === 'string' ? item : item?.name)),
    ...(hotel.facilities || []),
  ].map(text).filter(Boolean))];
  if (amenities.length) {
    jsonLd.amenityFeature = amenities.map((name) => ({
      '@type': 'LocationFeatureSpecification',
      name,
      value: true,
    }));
  }
  return { title, description, canonical, image: images[0] || '', jsonLd };
}

export function listingSeoMetadata(cityName = '', cityKey = '') {
  const readableCity = text(cityName);
  if (readableCity) {
    return {
      title: `Hotels in ${readableCity} | HotelUpWala`,
      description: `Browse publicly listed hotels and stays in ${readableCity}. Compare property details and amenities on HotelUpWala.`,
      canonical: `${SEO_SITE_ORIGIN}/hotels?city=${encodeURIComponent((cityKey || readableCity).toLowerCase())}`,
      robots: 'index,follow',
    };
  }
  return {
    title: 'Explore Hotels Across India | HotelUpWala',
    description: 'Browse hotels and stays across India. Compare real property details, amenities and available prices on HotelUpWala.',
    canonical: `${SEO_SITE_ORIGIN}/hotels`,
    robots: 'index,follow',
  };
}

export function pageSeoMetadata(path) {
  const pages = {
    '/': ['Book Hotels, Resorts & Homestays Across India | HotelUpWala', 'Discover places to stay across India. Compare hotel details, amenities and prices, then book your next trip with HotelUpWala.'],
    '/about': ['About HotelUpWala | Hotel Booking Across India', 'Learn about HotelUpWala, a hotel booking marketplace connecting travellers with stays across India.'],
    '/contact': ['Contact HotelUpWala | Customer Support', 'Contact HotelUpWala for help with hotel searches, reservations, or questions about our booking service.'],
    '/faq': ['Frequently Asked Questions | HotelUpWala', 'Find answers to common questions about finding stays and booking through HotelUpWala.'],
    '/offers': ['Hotel Offers & Deals | HotelUpWala', 'See current public offers for stays listed on HotelUpWala. Check offer terms and availability before booking.'],
    '/privacy-policy': ['Privacy Policy | HotelUpWala', 'Read how HotelUpWala handles personal information when you use our website and services.'],
    '/terms-conditions': ['Terms and Conditions | HotelUpWala', 'Read the terms and conditions for using the HotelUpWala website and booking services.'],
    '/cancellation-policy': ['Cancellation Policy | HotelUpWala', 'Review HotelUpWala cancellation information and property-specific booking terms.'],
  };
  const [title, description] = pages[path] || ['HotelUpWala | Discover Stays. Book Comfort. Travel Better.', 'Discover places to stay across India with HotelUpWala.'];
  return { title, description, canonical: `${SEO_SITE_ORIGIN}${path}`, robots: pages[path] ? 'index,follow' : 'noindex,follow' };
}

export function prerenderHtml({ title, description, canonical, robots = 'index,follow', image = '', jsonLd, heading = '', body = '' }) {
  const metaImage = image ? `<meta property="og:image" content="${escapeHtml(image)}">\n<meta name="twitter:image" content="${escapeHtml(image)}">` : '';
  const jsonLdTag = jsonLd
    ? `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="${escapeHtml(robots)}">
  <link rel="canonical" href="${escapeHtml(canonical)}">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escapeHtml(canonical)}">
  ${metaImage}
  <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  ${jsonLdTag}
</head>
<body>
  <main>
    ${heading ? `<h1>${escapeHtml(heading)}</h1>` : ''}
    ${body ? `<p>${escapeHtml(body)}</p>` : ''}
  </main>
</body>
</html>`;
}
