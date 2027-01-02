import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { extractError } from '../../utils/format.js';
import SeoHead from '../../seo/SeoHead.jsx';
import { pageSeo } from '../../seo/hotelSeo.js';
import { publicApi } from '../../services/publicService.js';
import HotelCard from '../../components/ui/HotelCard.jsx';
import HotelSearchForm from '../../components/ui/HotelSearchForm.jsx';
import ErrorState from '../../components/ui/ErrorState.jsx';
import EmptyState from '../../components/ui/EmptyState.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { sanitizeHotelSearchParams } from '../utils/hotelSearchParams.js';
import { isComingSoonDestination } from '../utils/destinationAvailability.js';

function ListingSkeleton() {
  return (
    <div className="hotel-grid listing-grid" role="status" aria-busy="true">
      <span className="sr-only">Looking for lovely places to stay...</span>
      {Array.from({ length: 6 }).map((_, index) => (
        <div className="hotel-skeleton" key={index} aria-hidden="true">
          <span className="sk-image" />
          <span className="sk-line w40" />
          <span className="sk-line w80" />
          <span className="sk-line w60" />
        </div>
      ))}
    </div>
  );
}

export default function HotelsPage() {
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState({ items: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [cityCatalog, setCityCatalog] = useState(null);
  const [cityCatalogError, setCityCatalogError] = useState('');
  const queryString = params.toString();
  const sanitizedQueryString = useMemo(
    () => new URLSearchParams(sanitizeHotelSearchParams(new URLSearchParams(queryString))).toString(),
    [queryString],
  );
  const filters = useMemo(
    () => Object.fromEntries(new URLSearchParams(sanitizedQueryString).entries()),
    [sanitizedQueryString],
  );

  const loadHotels = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requestParams = sanitizeHotelSearchParams(new URLSearchParams(sanitizedQueryString));
      const response = await publicApi.searchHotels(requestParams);
      setResult({ items: response.data || [], meta: response.meta || null });
    } catch (err) {
      setError(extractError(err, 'We could not find stays for this search.'));
      setResult({ items: [], meta: null });
    } finally {
      setLoading(false);
    }
  }, [sanitizedQueryString]);

  useEffect(() => {
    loadHotels();
  }, [loadHotels]);

  useEffect(() => {
    if (!filters.city) {
      setCityCatalog(null);
      setCityCatalogError('');
      return undefined;
    }

    let active = true;
    setCityCatalog(null);
    setCityCatalogError('');
    publicApi.cities()
      .then((cities) => {
        if (active) setCityCatalog(Array.isArray(cities) ? cities : []);
      })
      .catch((err) => {
        if (active) setCityCatalogError(extractError(err, 'Destination availability could not be checked.'));
      });
    return () => {
      active = false;
    };
  }, [filters.city]);

  useEffect(() => {
    if (sanitizedQueryString !== queryString) {
      setParams(new URLSearchParams(sanitizedQueryString), { replace: true });
    }
  }, [queryString, sanitizedQueryString, setParams]);

  const updateParams = (updates) => {
    const next = new URLSearchParams(sanitizeHotelSearchParams(params));
    Object.entries(updates).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    setParams(next);
  };
  const setPage = (page) => {
    updateParams({ page: String(page) });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const cityLabel = filters.city ? filters.city.replace(/-/g, ' ') : '';
  const seo = useMemo(() => {
    const listingSeo = pageSeo('/hotels', sanitizedQueryString, cityLabel);
    const cityOnly = Boolean(filters.city)
      && [...new URLSearchParams(sanitizedQueryString).keys()].every((key) => key === 'city');
    if (cityOnly && !loading && Number(result.meta?.total || 0) === 0) {
      listingSeo.robots = 'noindex,follow';
      listingSeo.canonical = 'https://www.hotelupwala.com/hotels';
    }
    return listingSeo;
  }, [cityLabel, filters.city, loading, result.meta, sanitizedQueryString]);
  const formKey = ['city', 'q', 'checkIn', 'checkOut', 'adults', 'children', 'rooms', 'roomGuests']
    .map((key) => filters[key] || '')
    .join('|');
  const stayQuery = new URLSearchParams();
  ['checkIn', 'checkOut', 'adults', 'children', 'rooms', 'roomGuests'].forEach((key) => {
    if (filters[key]) stayQuery.set(key, filters[key]);
  });
  const hasSearchFilters = ['city', 'q', 'checkIn', 'checkOut', 'adults', 'children', 'rooms', 'roomGuests', 'propertyType']
    .some((key) => Boolean(filters[key]));
  const comingSoon = cityCatalog !== null
    && !cityCatalogError
    && isComingSoonDestination(filters.city, cityCatalog);

  return (
    <>
    <SeoHead seo={seo} />
    <section className="page-section wrap listing-page">
      <div className="listing-top">
        <div>
          <span className="eyebrow">Find your next stay</span>
          <h1>{cityLabel ? `Stays in ${cityLabel}` : 'A place for your next chapter.'}</h1>
          <p>Browse stays from our hotel partners and find the one that feels right.</p>
        </div>
      </div>
      <div className="listing-search">
        <HotelSearchForm
          key={formKey}
          compact
          initial={{
            city: filters.city || '',
            q: filters.q || '',
            checkIn: filters.checkIn || '',
            checkOut: filters.checkOut || '',
            adults: filters.adults || '2',
            children: filters.children || '0',
            rooms: filters.rooms || '1',
            roomGuests: filters.roomGuests || '',
          }}
        />
      </div>

      <div className="listing-results">
        {loading ? (
          <ListingSkeleton />
        ) : error ? (
          <ErrorState message={error} onRetry={loadHotels} />
        ) : result.items.length ? (
          <>
            <div className="hotel-grid listing-grid">
              {result.items.map((hotel) => (
                <HotelCard key={hotel.id || hotel.slug} hotel={hotel} searchParams={stayQuery.toString()} />
              ))}
            </div>
            <Pagination meta={result.meta} onPageChange={setPage} />
          </>
        ) : filters.city && cityCatalog === null && !cityCatalogError ? (
          <EmptyState
            title="Checking destination"
            description="We’re checking whether stays are available in this location."
          />
        ) : (
          <EmptyState
            title={comingSoon ? 'Coming Soon' : 'No stays found just yet'}
            description={comingSoon
              ? `We’re preparing stays in ${cityLabel}. Please check back soon.`
              : cityCatalogError
                ? `${hasSearchFilters ? 'Try a different city or dates to see more places.' : 'New stays are on the way. Please check back soon.'} ${cityCatalogError}`
                : hasSearchFilters
                  ? 'Try a different city or dates to see more places.'
                  : 'New stays are on the way. Please check back soon.'}
          />
        )}
      </div>
    </section>
    </>
  );
}