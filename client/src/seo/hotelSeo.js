export const SITE_ORIGIN = 'https://www.hotelupwala.com';

const text = (value) => (typeof value === 'string' ? value.trim() : '');
const absoluteUrl = (value) => {
  if (!value) return '';
  try {
    const url = new URL(value, SITE_ORIGIN);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
};

export function hotelStructuredData(hotel, canonical) {
  const address = hotel.address || {};
  const addressParts = [
    address.line1,
    address.line2,
    address.locality,
  ].filter((part) => typeof part === 'string' && part.trim());
  const structured = {
    '@context': 'https://schema.org',
    '@type': 'Hotel',
    name: hotel.hotelName,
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
  const description = text(hotel.description);
  if (description) structured.description = description;
  const imageItems = hotel.images || [];
  const orderedImages = [
    ...imageItems.filter((image) => image?.isPrimary),
    ...imageItems.filter((image) => !image?.isPrimary),
  ];
  const images = orderedImages
    .map((image) => absoluteUrl(typeof image === 'string' ? image : image?.url))
    .filter(Boolean);
  if (images.length) structured.image = [...new Set(images)];
  if (Number.isFinite(hotel.latitude) && Number.isFinite(hotel.longitude)) {
    structured.geo = {
      '@type': 'GeoCoordinates',
      latitude: hotel.latitude,
      longitude: hotel.longitude,
    };
  }
  if (Number.isFinite(hotel.starRating) && hotel.starRating > 0) {
    structured.starRating = {
      '@type': 'Rating',
      ratingValue: hotel.starRating,
      bestRating: 5,
    };
  }
  if (Number(hotel.totalReviews) > 0 && Number(hotel.averageRating) > 0) {
    structured.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Number(hotel.averageRating),
      reviewCount: Number(hotel.totalReviews),
      bestRating: 10,
      worstRating: 0,
    };
  }
  if (Number(hotel.startingPrice) > 0) {
    structured.priceRange = `INR ${Number(hotel.startingPrice)} per night`;
  }
  const amenities = [...new Set([
    ...(hotel.amenities || []).map((amenity) => (typeof amenity === 'string' ? amenity : amenity?.name)),
    ...(hotel.facilities || []),
  ].map(text).filter(Boolean))];
  if (amenities.length) {
    structured.amenityFeature = amenities.map((name) => ({
      '@type': 'LocationFeatureSpecification',
      name,
      value: true,
    }));
  }
  return structured;
}

export function hotelSeo(hotel) {
  const slug = text(hotel.slug);
  const canonical = `${SITE_ORIGIN}/hotels/${encodeURIComponent(slug)}`;
  const location = [hotel.city, hotel.state].map(text).filter(Boolean).join(', ');
  const title = `${text(hotel.hotelName)} in ${location} | HotelUpWala - ${slug}`;
  const sourceDescription = text(hotel.description).replace(/\s+/g, ' ');
  const excerpt = sourceDescription.length > 115
    ? `${sourceDescription.slice(0, 115).replace(/\s+\S*$/, '')}…`
    : sourceDescription;
  const descriptionPrefix = excerpt ? `${excerpt} ` : '';
  const description = `${descriptionPrefix}Explore ${text(hotel.hotelName)} in ${location} on HotelUpWala.`;
  const images = hotel.images || [];
  const image = [
    ...images.filter((item) => item?.isPrimary),
    ...images.filter((item) => !item?.isPrimary),
  ]
    .map((item) => absoluteUrl(typeof item === 'string' ? item : item?.url))
    .find(Boolean);
  return {
    title,
    description,
    canonical,
    image,
    type: 'website',
    robots: 'index,follow',
    jsonLd: hotelStructuredData(hotel, canonical),
  };
}

export function pageSeo(pathname, search = '', cityName = '') {
  const params = new URLSearchParams(search);
  const city = params.get('city')?.trim() || '';
  const readableCity = cityName.trim()
    || city.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const isCityPage = pathname === '/hotels' && Boolean(city);
  const pages = {
    '/': {
      title: 'Book Hotels, Resorts & Homestays Across India | HotelUpWala',
      description: 'Discover places to stay across India. Compare hotel details, amenities and prices, then book your next trip with HotelUpWala.',
    },
    '/hotels': {
      title: 'Explore Hotels Across India | HotelUpWala',
      description: 'Browse hotels and stays across India. Compare real property details, amenities and available prices on HotelUpWala.',
    },
    '/about': {
      title: 'About HotelUpWala | Hotel Booking Across India',
      description: 'Learn about HotelUpWala, a hotel booking marketplace connecting travellers with stays across India.',
    },
    '/contact': {
      title: 'Contact HotelUpWala | Customer Support',
      description: 'Contact HotelUpWala for help with hotel searches, reservations, or questions about our booking service.',
    },
    '/faq': {
      title: 'Frequently Asked Questions | HotelUpWala',
      description: 'Find answers to common questions about finding stays and booking through HotelUpWala.',
    },
    '/offers': {
      title: 'Hotel Offers & Deals | HotelUpWala',
      description: 'See current public offers for stays listed on HotelUpWala. Check offer terms and availability before booking.',
    },
    '/privacy-policy': {
      title: 'Privacy Policy | HotelUpWala',
      description: 'Read how HotelUpWala handles personal information when you use our website and services.',
    },
    '/terms-conditions': {
      title: 'Terms and Conditions | HotelUpWala',
      description: 'Read the terms and conditions for using the HotelUpWala website and booking services.',
    },
    '/cancellation-policy': {
      title: 'Cancellation Policy | HotelUpWala',
      description: 'Review HotelUpWala cancellation information and property-specific booking terms.',
    },
  };
  const page = isCityPage
    ? {
      title: `Hotels in ${readableCity} | HotelUpWala`,
      description: `Browse publicly listed hotels and stays in ${readableCity}. Compare property details and amenities on HotelUpWala.`,
    }
    : pages[pathname];
  const indexable = Boolean(page) && (
    pathname !== '/hotels'
    || !params.toString()
    || (isCityPage && [...params.keys()].every((key) => key === 'city'))
  );
  const query = isCityPage && indexable ? `?city=${encodeURIComponent(city.toLowerCase())}` : '';
  return {
    title: page?.title || 'HotelUpWala | Discover Stays. Book Comfort. Travel Better.',
    description: page?.description || 'Discover places to stay across India with HotelUpWala.',
    canonical: `${SITE_ORIGIN}${isCityPage ? '/hotels' : pathname}${query}`,
    type: 'website',
    robots: indexable ? 'index,follow' : 'noindex,follow',
  };
}

function setMeta(attribute, key, content) {
  const selector = `meta[${attribute}="${key}"]`;
  let element = document.head.querySelector(selector);
  if (!content) {
    element?.remove();
    return;
  }
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

export function applySeoToDocument(seo) {
  if (typeof document === 'undefined') return;
  document.title = seo.title;
  setMeta('name', 'description', seo.description);
  setMeta('name', 'robots', seo.robots || 'index,follow');
  setMeta('property', 'og:title', seo.title);
  setMeta('property', 'og:description', seo.description);
  setMeta('property', 'og:type', seo.type || 'website');
  setMeta('property', 'og:url', seo.canonical);
  setMeta('property', 'og:image', seo.image);
  setMeta('name', 'twitter:card', seo.image ? 'summary_large_image' : 'summary');
  setMeta('name', 'twitter:title', seo.title);
  setMeta('name', 'twitter:description', seo.description);
  setMeta('name', 'twitter:image', seo.image);
  let canonical = document.head.querySelector('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = seo.canonical;
  let jsonLd = document.head.querySelector('#hotelupwala-jsonld');
  if (seo.jsonLd) {
    if (!jsonLd) {
      jsonLd = document.createElement('script');
      jsonLd.id = 'hotelupwala-jsonld';
      jsonLd.type = 'application/ld+json';
      document.head.appendChild(jsonLd);
    }
    jsonLd.textContent = JSON.stringify(seo.jsonLd);
  } else {
    jsonLd?.remove();
  }
}

export function hotelNotFoundSeo(slug) {
  return {
    title: 'Hotel not found | HotelUpWala',
    description: 'This hotel page is not available on HotelUpWala.',
    canonical: `${SITE_ORIGIN}/hotels/${encodeURIComponent(slug)}`,
    robots: 'noindex,follow',
    type: 'website',
  };
}

export function seoHtmlTags(seo) {
  const escapeAttribute = (value) => String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const meta = (attribute, key, value) => (value
    ? `<meta ${attribute}="${escapeAttribute(key)}" content="${escapeAttribute(value)}">`
    : '');
  const tags = [
    `<title>${escapeAttribute(seo.title)}</title>`,
    meta('name', 'description', seo.description),
    meta('name', 'robots', seo.robots || 'index,follow'),
    `<link rel="canonical" href="${escapeAttribute(seo.canonical)}">`,
    meta('property', 'og:title', seo.title),
    meta('property', 'og:description', seo.description),
    meta('property', 'og:type', seo.type || 'website'),
    meta('property', 'og:url', seo.canonical),
    meta('property', 'og:image', seo.image),
    meta('name', 'twitter:card', seo.image ? 'summary_large_image' : 'summary'),
    meta('name', 'twitter:title', seo.title),
    meta('name', 'twitter:description', seo.description),
    meta('name', 'twitter:image', seo.image),
  ];
  if (seo.jsonLd) {
    const json = JSON.stringify(seo.jsonLd).replace(/</g, '\\u003c');
    tags.push(`<script id="hotelupwala-jsonld" type="application/ld+json">${json}</script>`);
  }
  return tags.join('\n');
}
