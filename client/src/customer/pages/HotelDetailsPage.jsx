import {
  ArrowLeft, ArrowRight, Baby, BadgeCheck, Bath, BedDouble, Building2, CalendarDays, Car, Check, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, Cigarette, Clock3, Coffee, ConciergeBell, Copy, Dumbbell, Fan, Flame, Heart, Home, Info,
  Lock, LogIn, LogOut, MapPin, Maximize2, Minus, Navigation, PawPrint, Pencil, Plane, Plus, Search, Share2, ShieldCheck,
  Shirt, Snowflake, Sparkles, Star, Tv, Umbrella, Users, Utensils, Waves, Wifi, Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { publicApi } from '../../services/publicService.js';
import { customerService } from '../../services/customerService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { addDays, extractError, inr, todayISO } from '../../utils/format.js';
import { customerImageUrl } from '../utils/media.js';
import RoomGuestSelector from '../../components/ui/RoomGuestSelector.jsx';
import { dayAfter, openDatePicker } from '../../utils/datePicker.js';
import { getRoomGuestTotals, isValidRoomGuests, parseRoomGuests, roomGuestSearchParams } from '../utils/roomGuests.js';
import ErrorState from '../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../components/ui/LoadingState.jsx';
import StarRating from '../../components/ui/StarRating.jsx';
import HotelGallery from '../components/HotelGallery.jsx';
import NearbyPlaces from '../components/NearbyPlaces.jsx';
import ExploreDestination from '../components/ExploreDestination.jsx';
import HotelCard from '../../components/ui/HotelCard.jsx';
import '../../styles/customer/hotel-details.css';
import '../../styles/customer/hotel-details-pro.css';
import SeoHead from '../../seo/SeoHead.jsx';
import { hotelNotFoundSeo, hotelSeo } from '../../seo/hotelSeo.js';

const roomIdOf = (room) => String(room?.id || room?._id || '');
const nameOf = (item) => (typeof item === 'string' ? item : item?.name || '');

function iconFor(label = '') {
  const text = label.toLowerCase();
  if (/wi-?fi|internet|wireless/.test(text)) return Wifi;
  if (/park|garage|valet/.test(text)) return Car;
  if (/restaurant|dining|breakfast|kitchen|food|cafe|bar\b/.test(text)) return Utensils;
  if (/\bac\b|a\/c|air.?con|cooling/.test(text)) return Snowflake;
  if (/\btv\b|television/.test(text)) return Tv;
  if (/security|cctv|safe|guard/.test(text)) return ShieldCheck;
  if (/pool|swim/.test(text)) return Waves;
  if (/gym|fitness/.test(text)) return Dumbbell;
  if (/spa|massage|salon/.test(text)) return Sparkles;
  if (/bath|shower|geyser|toilet/.test(text)) return Bath;
  if (/beach|sea|sand/.test(text)) return Umbrella;
  if (/bonfire|fire|barbecue|bbq/.test(text)) return Flame;
  if (/laundry|iron|wash/.test(text)) return Shirt;
  if (/coffee|tea|kettle/.test(text)) return Coffee;
  if (/airport|shuttle|pickup|pick-?up|transfer/.test(text)) return Plane;
  if (/room service|concierge|reception|front desk|24/.test(text)) return ConciergeBell;
  if (/fan|ventilat|heater|heating/.test(text)) return Fan;
  if (/baby|child|kids|cot|crib/.test(text)) return Baby;
  if (/pet/.test(text)) return PawPrint;
  return Check;
}

function prettyDate(iso) {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function reviewDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

const looseKey = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const tidyToken = (value) => value.replace(/^[\s.,;]+|[\s.,;]+$/g, '').replace(/\s+/g, ' ');
const casePart = (value) => (value === value.toLowerCase() ? value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase()) : value);

function editDistance(first, second) {
  const row = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let i = 1; i <= first.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= second.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (first[i - 1] === second[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[second.length];
}

// Same place written twice (exact, or a small typo in a long word-only name like "Uttar Pradesh" / "Uttar Pardesh").
function sameToken(first, second) {
  const a = looseKey(first);
  const b = looseKey(second);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.length >= 10 && b.length >= 10 && /^[a-z]+$/.test(a) && /^[a-z]+$/.test(b) && editDistance(a, b) <= 2;
}

// Joins address pieces into one clean line: splits comma-lists, drops repeats, tidies stray punctuation,
// and keeps the postal code and country at the end.
function buildAddress(parts, { postal, country } = {}) {
  const tokens = [];
  parts
    .filter((part) => typeof part === 'string' || typeof part === 'number')
    .flatMap((part) => String(part).split(','))
    .map(tidyToken)
    .filter(Boolean)
    .forEach((token) => {
      if (!tokens.some((existing) => sameToken(existing, token))) tokens.push(casePart(token));
    });
  const postalText = postal ? tidyToken(String(postal)) : '';
  const countryText = country ? tidyToken(String(country)) : '';
  const main = tokens.filter((token) => !(postalText && sameToken(token, postalText)) && !(countryText && sameToken(token, countryText)));
  return [...main, postalText, countryText ? casePart(countryText) : ''].filter(Boolean).join(', ');
}

function ratingLabel(score) {
  // Hotel averageRating is on a 0-10 scale (individual reviews are 1-5).
  if (score >= 9) return 'Excellent';
  if (score >= 8) return 'Very good';
  if (score >= 6) return 'Good';
  return 'Fair';
}

const initialOf = (name = '') => (String(name).trim().charAt(0) || 'G').toUpperCase();
const ABOUT_LIMIT = 360;
const AMENITY_LIMIT = 12;

const sortReviews = (list, mode) => [...list].sort((a, b) => (
  mode === 'high' ? b.rating - a.rating : mode === 'low' ? a.rating - b.rating : new Date(b.createdAt) - new Date(a.createdAt)
));

export default function HotelDetailPage() {
  const [reviewSort, setReviewSort] = useState('recent');
  const [reviewCount, setReviewCount] = useState(4);
  const { idOrSlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const auth = useAuth('customer');
  const checkInRef = useRef(null);
  const checkOutRef = useRef(null);
  const summaryRef = useRef(null);
  const loadRequestRef = useRef(0);
  const loadedHotelIdRef = useRef('');
  const [hotel, setHotel] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [wishlisted, setWishlisted] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState('');
  const [amenitiesExpanded, setAmenitiesExpanded] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [privacyPolicyExpanded, setPrivacyPolicyExpanded] = useState(false);
  const [roomImageIndexes, setRoomImageIndexes] = useState({});
  const [editStay, setEditStay] = useState(false);
  const [activeSection, setActiveSection] = useState('rooms');
  const searchKey = searchParams.toString();
  const detailParams = useMemo(() => {
    const currentParams = new URLSearchParams(searchKey);
    const scalarParams = Object.fromEntries(
      ['checkIn', 'checkOut', 'adults', 'children', 'rooms']
        .filter((key) => currentParams.has(key))
        .map((key) => [key, currentParams.get(key)])
    );
    const roomGuests = parseRoomGuests(currentParams.get('roomGuests'), scalarParams);
    return { ...scalarParams, ...roomGuestSearchParams(roomGuests) };
  }, [searchKey]);
  const requestedRoomId = new URLSearchParams(searchKey).get('roomId');
  const [stayForm, setStayForm] = useState({
    checkIn: searchParams.get('checkIn') || '',
    checkOut: searchParams.get('checkOut') || '',
    roomGuests: parseRoomGuests(searchParams.get('roomGuests'), {
      rooms: searchParams.get('rooms') || '1',
      adults: searchParams.get('adults') || '2',
      children: searchParams.get('children') || '0',
    }),
  });

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    if (loadedHotelIdRef.current !== idOrSlug) setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const [hotelData, reviewData] = await Promise.all([
        publicApi.hotelDetails(idOrSlug, detailParams),
        publicApi.hotelReviews(idOrSlug, { page: 1, limit: 6 }).catch(() => ({ data: [] })),
      ]);
      if (requestId !== loadRequestRef.current) return;
      setHotel(hotelData);
      loadedHotelIdRef.current = idOrSlug;
      setSelectedRoomId((current) => hotelData.rooms?.some((room) => roomIdOf(room) === current)
        ? current
        : roomIdOf(hotelData.rooms?.find((room) => roomIdOf(room) === requestedRoomId) || hotelData.rooms?.[0]));
      setReviews(reviewData.data || []);
    } catch (err) {
      if (requestId !== loadRequestRef.current) return;
      setError(extractError(err, 'This stay could not be found.'));
      setNotFound(err?.response?.status === 404);
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [detailParams, idOrSlug, requestedRoomId]);

  const selectedRoom = hotel?.rooms?.find((room) => roomIdOf(room) === selectedRoomId);
  const roomAvailabilityMatchesForm = Boolean(
    hotel?.stay
    && hotel.stay.checkIn === stayForm.checkIn
    && hotel.stay.checkOut === stayForm.checkOut
    && JSON.stringify(hotel.stay.roomGuests || []) === JSON.stringify(stayForm.roomGuests)
  );
  const quotePayload = useMemo(() => {
    const hotelId = hotel?.id || hotel?._id;
    if (!hotelId || !selectedRoomId || !stayForm.checkIn || !stayForm.checkOut || stayForm.checkOut <= stayForm.checkIn) return null;
    const totals = getRoomGuestTotals(stayForm.roomGuests);
    return {
      hotelId,
      roomId: selectedRoomId,
      checkIn: stayForm.checkIn,
      checkOut: stayForm.checkOut,
      rooms: stayForm.roomGuests.length,
      ...totals,
      roomGuests: stayForm.roomGuests,
    };
  }, [hotel, selectedRoomId, stayForm.checkIn, stayForm.checkOut, stayForm.roomGuests]);
  const quoteKey = quotePayload ? JSON.stringify(quotePayload) : '';
  const displayedQuote = quote?.key === quoteKey ? quote.data : null;

  useEffect(() => {
    if (!quoteKey) {
      setQuote(null);
      setQuoteError('');
      setQuoteLoading(false);
      return undefined;
    }
    let active = true;
    setQuote(null);
    setQuoteError('');
    setQuoteLoading(true);
    publicApi.bookingQuote(JSON.parse(quoteKey))
      .then((result) => { if (active) setQuote({ key: quoteKey, data: result }); })
      .catch((err) => { if (active) setQuoteError(extractError(err, 'A current quote is not available for this selection.')); })
      .finally(() => { if (active) setQuoteLoading(false); });
    return () => { active = false; };
  }, [quoteKey]);

  useEffect(() => {
    setStayForm((current) => ({
      ...current,
      ...detailParams,
      roomGuests: parseRoomGuests(detailParams.roomGuests, detailParams),
    }));
    load();
  }, [detailParams, idOrSlug, load]);

  useEffect(() => {
    if (!hotel) return undefined;
    const sectionIds = ['rooms', 'about', 'amenities', 'policies', 'location', 'reviews'];
    let rafId = null;
    const updateActive = () => {
      rafId = null;
      const offset = 180;
      let current = sectionIds[0];
      for (const id of sectionIds) {
        const element = document.getElementById(id);
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        if (rect.top <= offset) current = id;
      }
      setActiveSection(current);
    };
    const onScroll = () => {
      if (rafId === null) rafId = window.requestAnimationFrame(updateActive);
    };
    updateActive();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [hotel, reviews.length]);

  useEffect(() => {
    const hotelId = hotel?.id || hotel?._id;
    if (!auth.isAuthenticated || !hotelId) {
      setWishlisted(false);
      return;
    }
    customerService.wishlistIds()
      .then((ids) => setWishlisted(ids.some((id) => String(id) === String(hotelId))))
      .catch(() => setWishlisted(false));
  }, [auth.isAuthenticated, hotel]);

  const toggleWishlist = async () => {
    if (!auth.isAuthenticated) {
      navigate('/login');
      return;
    }
    const hotelId = hotel?.id || hotel?._id;
    if (!hotelId || wishlistBusy) return;
    setWishlistBusy(true);
    try {
      if (wishlisted) await customerService.removeWishlist(hotelId);
      else await customerService.addWishlist(hotelId);
      setWishlisted(!wishlisted);
      toast.success(wishlisted ? 'Removed from your wishlist.' : 'Saved to your wishlist.');
    } catch (err) {
      toast.error(extractError(err, 'Could not update your wishlist.'));
    } finally {
      setWishlistBusy(false);
    }
  };

  const shareHotel = async () => {
    const shareData = { title: hotel.hotelName, url: window.location.href };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(shareData.url);
      toast.success('Link copied to clipboard.');
    } catch (err) {
      if (err.name === 'AbortError') return;
      try {
        const input = document.createElement('textarea');
        input.value = shareData.url;
        input.setAttribute('readonly', '');
        input.style.position = 'absolute';
        input.style.left = '-9999px';
        document.body.append(input);
        input.select();
        const copied = document.execCommand('copy');
        input.remove();
        if (!copied) throw new Error('Clipboard unavailable');
        toast.success('Link copied to clipboard.');
      } catch {
        toast.error('Could not copy this link on your device.');
      }
    }
  };

  const checkAvailability = (event) => {
    event.preventDefault();
    if (!stayForm.checkIn || !stayForm.checkOut || stayForm.checkOut <= stayForm.checkIn) {
      toast.error('Choose valid check-in and check-out dates to check availability.');
      return;
    }
    const params = new URLSearchParams({
      checkIn: stayForm.checkIn,
      checkOut: stayForm.checkOut,
      ...roomGuestSearchParams(stayForm.roomGuests),
    });
    setEditStay(false);
    navigate(`/hotels/${idOrSlug}?${params.toString()}`);
  };

  const updateRoomGuests = (roomGuests) => {
    setStayForm((current) => ({ ...current, roomGuests }));
    const params = new URLSearchParams(searchKey);
    for (const key of ['checkIn', 'checkOut']) {
      if (stayForm[key]) params.set(key, stayForm[key]);
      else params.delete(key);
    }
    Object.entries(roomGuestSearchParams(roomGuests)).forEach(([key, value]) => params.set(key, value));
    setSearchParams(params, { replace: true });
  };

  const continueToCheckout = () => {
    if (!displayedQuote || !selectedRoomId) return;
    const params = new URLSearchParams({
      hotelId: String(hotel.id || hotel._id),
      roomId: selectedRoomId,
      checkIn: stayForm.checkIn,
      checkOut: stayForm.checkOut,
      ...roomGuestSearchParams(stayForm.roomGuests),
    });
    navigate(`/checkout?${params.toString()}`);
  };

  const scrollToSummary = () => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const selectRoom = (roomId, { scroll = false } = {}) => {
    setSelectedRoomId(roomId);
    if (scroll && window.matchMedia('(max-width: 1100px)').matches) scrollToSummary();
  };

  const setRoomCount = (roomId, count) => {
    setSelectedRoomId(roomId);
    const base = stayForm.roomGuests;
    const next = base.slice(0, count);
    while (next.length < count) next.push({ ...(base[base.length - 1] || { adults: 2, children: 0 }) });
    if (isValidRoomGuests(next)) updateRoomGuests(next);
  };

  if (loading) return <PageLoader message="Opening the details of this stay..." />;
  if (error) {
    return (
      <>
        <SeoHead seo={notFound ? hotelNotFoundSeo(idOrSlug) : undefined} />
        <section className="wrap page-section">
          <Link className="subtle-link" to="/hotels"><ArrowLeft size={16} /> Back to stays</Link>
          <ErrorState message={error} onRetry={load} />
        </section>
      </>
    );
  }

  const images = (hotel.images || []).map(customerImageUrl).filter(Boolean);
  const postalCode = hotel.postalCode || hotel.address?.postalCode || hotel.pincode;
  const countryName = hotel.country || hotel.address?.country;
  const address = buildAddress(
    [hotel.address?.line1, hotel.address?.line2, hotel.address?.locality, hotel.city, hotel.state],
    { postal: postalCode, country: countryName }
  );
  const shortLocation = buildAddress([hotel.address?.locality, hotel.city, hotel.state]);
  const hasCoordinates = Number.isFinite(hotel.latitude) && Number.isFinite(hotel.longitude);
  const mapLink = hasCoordinates
    ? `https://www.google.com/maps/search/?api=1&query=${hotel.latitude},${hotel.longitude}`
    : address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.hotelName}, ${address}`)}` : '';
  const categoryLabel = hotel.category?.name || hotel.propertyType;
  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(`${hotel.hotelName}, ${address}`);
      toast.success('Address copied.');
    } catch {
      toast.error('Could not copy the address on this device.');
    }
  };
  const scrollToReviews = () => document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const hotelHighlights = [
    ...(hotel.highlights || []),
    ...(hotel.amenities || []).map(nameOf),
    ...(hotel.facilities || []),
  ]
    .filter((highlight) => typeof highlight === 'string' && highlight.trim())
    .filter((highlight, index, list) => list.findIndex((item) => item.trim().toLowerCase() === highlight.trim().toLowerCase()) === index);
  const datesValid = Boolean(stayForm.checkIn && stayForm.checkOut && stayForm.checkOut > stayForm.checkIn);
  const showStayForm = editStay || !datesValid;
  const policyOf = (room) => room?.cancellationPolicy || hotel.cancellationPolicy;
  const isFreeCancel = (room) => {
    const policy = policyOf(room);
    return policy?.type === 'free' || /free cancel/i.test(policy?.description || '');
  };
  const hotelFreeHours = hotel.cancellationPolicy?.type === 'free'
    ? hotel.cancellationPolicy.rules?.find((rule) => rule.refundPercent === 100)?.hoursBeforeCheckIn
    : null;
  const focusBookingForm = () => {
    setEditStay(true);
    scrollToSummary();
  };
  const quoteRoomCharges = displayedQuote ? (displayedQuote.roomCharges ?? displayedQuote.subtotal ?? 0) : 0;
  const propertyFeatures = [...(hotel.amenities || []).map(nameOf), ...(hotel.facilities || []).map(nameOf)]
    .filter((feature) => typeof feature === 'string' && feature.trim())
    .filter((feature, index, list) => list.findIndex((item) => item.trim().toLowerCase() === feature.trim().toLowerCase()) === index);
  const descriptionText = typeof hotel.description === 'string' ? hotel.description.trim() : '';
  const aboutIsLong = descriptionText.length > ABOUT_LIMIT;
  const textOf = (value) => (typeof value === 'string' ? value.trim() : '');
  const glanceFacts = [
    (hotel.category?.name || hotel.propertyType) && { key: 'type', Icon: Building2, label: 'Property', value: hotel.category?.name || hotel.propertyType },
    hotel.starRating > 0 && { key: 'stars', Icon: Star, label: 'Star rating', value: `${hotel.starRating}-star` },
    hotel.averageRating > 0 && { key: 'rating', Icon: Heart, label: 'Guest rating', value: `${Number(hotel.averageRating).toFixed(1)} / 10` },
    hotel.rooms?.length > 0 && { key: 'rooms', Icon: BedDouble, label: 'Room types', value: String(hotel.rooms.length) },
  ].filter(Boolean);
  const arrivalFacts = [
    hotel.checkInTime && { key: 'check-in', Icon: LogIn, label: 'Check-in', text: hotel.checkInTime },
    hotel.checkOutTime && { key: 'check-out', Icon: LogOut, label: 'Check-out', text: hotel.checkOutTime },
    hotel.policies?.idRequired && { key: 'id', Icon: BadgeCheck, label: 'ID proof', text: 'Photo identification required' },
    textOf(hotel.policies?.childPolicy) && { key: 'child', Icon: Baby, label: 'Children', text: textOf(hotel.policies.childPolicy), wide: true },
    textOf(hotel.policies?.extraBedPolicy) && { key: 'extra-bed', Icon: BedDouble, label: 'Extra beds', text: textOf(hotel.policies.extraBedPolicy), wide: true },
    hotel.policies?.smokingAllowed === true && { key: 'smoking', Icon: Cigarette, label: 'Smoking', text: 'Smoking allowed' },
    hotel.policies?.petsAllowed === true && { key: 'pets', Icon: PawPrint, label: 'Pets', text: 'Pets allowed' },
    hotel.policies?.other?.length > 0 && { key: 'other', Icon: Info, label: 'Good to know', text: hotel.policies.other.join(' · '), wide: true },
    textOf(hotel.cancellationPolicy?.description) && {
      key: 'cancellation',
      Icon: ShieldCheck,
      label: 'Cancellation & refunds',
      text: textOf(hotel.cancellationPolicy.description),
      tone: hotel.cancellationPolicy.type === 'free' ? 'good' : '',
      wide: true,
    },
  ].filter(Boolean);
  const showAbout = Boolean(descriptionText) || glanceFacts.length > 0;
  const seo = hotelSeo(hotel);

  return (
    <>
      <SeoHead seo={seo} />
      <article className="wrap hd-page">
        <nav className="hd-breadcrumb" aria-label="Breadcrumb">
          <Link to="/" aria-label="Home"><Home size={14} /></Link>
          <ChevronRight size={13} aria-hidden="true" />
          <Link to="/hotels">Hotels</Link>
          <ChevronRight size={13} aria-hidden="true" />
          <span aria-current="page">{hotel.hotelName}</span>
        </nav>

        <header className="hd-heading">
          <div className="hd-heading-main">
            {(categoryLabel || hotel.instantBooking || hotel.cancellationPolicy?.type === 'free') && (
              <div className="hd-tags">
                {categoryLabel && <span className="hd-tag is-type">{categoryLabel}</span>}
                {hotel.instantBooking && (
                  <span className="hd-tag is-good"><Zap size={12} /> Instant booking</span>
                )}
                {hotel.cancellationPolicy?.type === 'free' && (
                  <span className="hd-tag is-good"><CheckCircle2 size={12} /> Free cancellation</span>
                )}
              </div>
            )}
            <h1>{hotel.hotelName}</h1>
            {(hotel.starRating > 0 || hotel.averageRating > 0 || shortLocation) && (
              <div className="hd-rating-row">
                {hotel.starRating > 0 && <StarRating count={hotel.starRating} size={16} />}
                {hotel.averageRating > 0 && (
                  <span className="hd-score">
                    <b>{Number(hotel.averageRating).toFixed(1)}</b>
                    <span>{ratingLabel(Number(hotel.averageRating))}</span>
                  </span>
                )}
                {hotel.totalReviews > 0 && (
                  reviews.length > 0 ? (
                    <button type="button" className="hd-review-link" onClick={scrollToReviews}>
                      {hotel.totalReviews} review{hotel.totalReviews === 1 ? '' : 's'}
                    </button>
                  ) : (
                    <span className="hd-review-count">
                      {hotel.totalReviews} review{hotel.totalReviews === 1 ? '' : 's'}
                    </span>
                  )
                )}
                {shortLocation && (
                  <span className="hd-place-chip">
                    <MapPin size={13} className="text-[#e8821a]" aria-hidden="true" />
                    <span>{shortLocation}</span>
                  </span>
                )}
              </div>
            )}
            {address && (
              <div className="hd-address-block">
                <p className="hd-address">
                  <MapPin size={15} aria-hidden="true" className="shrink-0 text-[#e8821a]" />
                  <span>{address}</span>
                </p>
                <div className="hd-address-actions">
                  {mapLink && (
                    <a className="hd-address-action" href={mapLink} target="_blank" rel="noopener noreferrer">
                      <Navigation size={12} /> View on map
                    </a>
                  )}
                  <button className="hd-address-action" type="button" onClick={copyAddress}>
                    <Copy size={12} /> Copy address
                  </button>
                </div>
              </div>
            )}
          </div>
          <div className="hd-heading-actions">
            <button
              type="button"
              className={`hd-pill-btn ${wishlisted ? 'on' : ''}`}
              onClick={toggleWishlist}
              disabled={wishlistBusy}
            >
              <Heart size={16} fill={wishlisted ? 'currentColor' : 'none'} />
              <span>{wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}</span>
            </button>
            <button type="button" className="hd-pill-btn" onClick={shareHotel}>
              <Share2 size={16} />
              <span>Share</span>
            </button>
          </div>
        </header>

        <HotelGallery
          images={images}
          categories={(hotel.images || []).filter((i) => customerImageUrl(i)).map((i) => i.category || 'other')}
          hotelName={hotel.hotelName}
        />

        <section className="hd-highlights-strip" aria-label="Hotel highlights">
          <div className="hd-highlights-head">
            <h2><Star size={18} fill="currentColor" className="text-[#f5b731]" /> Hotel Highlights</h2>
          </div>
          {hotelHighlights.length > 0 ? (
            <ul className="hd-highlights-grid">
              {hotelHighlights.slice(0, 8).map((highlight) => {
                const Icon = iconFor(highlight);
                return (
                  <li className="hd-highlight-item" key={highlight}>
                    <span className="hd-highlight-icon" aria-hidden="true">
                      <Icon size={17} />
                    </span>
                    <span>{highlight}</span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="hd-muted">No highlights have been listed for this stay yet.</p>
          )}
        </section>

        <nav className="hdp-tabs" aria-label="Page sections">
          {[
            ['rooms', 'Rooms'],
            showAbout && ['about', 'About'],
            propertyFeatures.length > 0 && ['amenities', 'Amenities'],
            ['policies', 'Property Rules'],
            ['location', 'Location'],
            reviews.length > 0 && ['reviews', 'Guest Reviews'],
          ].filter(Boolean).map(([id, label]) => (
            <a
              className={`hdp-tab-link ${activeSection === id ? 'is-active' : ''}`}
              aria-current={activeSection === id ? 'location' : undefined}
              key={id}
              href={`#${id}`}
              onClick={() => setActiveSection(id)}
            >
              {label}
            </a>
          ))}
          <div className="hdp-tabs-right">
            {hotel.averageRating > 0 && (
              <span className="hdp-tabs-score">
                <Star size={13} fill="currentColor" /> {Number(hotel.averageRating).toFixed(1)}
              </span>
            )}
            <a className="hdp-tabs-cta" href="#rooms" onClick={() => setActiveSection('rooms')}>
              Choose a room <ArrowRight size={13} />
            </a>
          </div>
        </nav>

        <div className="hd-columns">
          <div className="hd-main [&>*+*]:mt-8">
            <section id="rooms" className="hd-rooms-section scroll-mt-[146px]" aria-labelledby="hd-rooms-title">
              <header className="hd-info-head">
                <span className="hd-info-icon" aria-hidden="true"><BedDouble size={20} /></span>
                <div>
                  <span className="hd-eyebrow">Curated accommodations</span>
                  <h2 id="hd-rooms-title">Choose Your Room</h2>
                  <p className="hd-section-sub">Compare room categories, inclusions, and live nightly rates</p>
                </div>
              </header>

              {hotel.rooms?.length > 0 ? (
                <div className="hd-room-list">
                  {hotel.rooms.map((room) => {
                    const roomId = roomIdOf(room);
                    const selected = roomId === selectedRoomId;
                    const roomImages = (room.images || []).map(customerImageUrl).filter(Boolean);
                    const imageIndex = roomImages.length ? Math.min(roomImageIndexes[roomId] || 0, roomImages.length - 1) : 0;
                    const moveRoomImage = (direction) => setRoomImageIndexes((current) => {
                      const currentIndex = Math.min(current[roomId] || 0, roomImages.length - 1);
                      return { ...current, [roomId]: (currentIndex + direction + roomImages.length) % roomImages.length };
                    });
                    const roomAmenities = (room.amenities || []).map(nameOf).filter(Boolean).slice(0, 3);
                    const specs = [
                      typeof room.maxGuests === 'number' && { Icon: Users, text: `Up to ${room.maxGuests} Guest${room.maxGuests === 1 ? '' : 's'}` },
                      room.roomSize && { Icon: Maximize2, text: room.roomSize },
                      room.bedType && { Icon: BedDouble, text: room.bedType },
                      ...roomAmenities.map((amenity) => ({ Icon: iconFor(amenity), text: amenity })),
                    ].filter(Boolean);
                    const live = roomAvailabilityMatchesForm && room.available && Number(room.pricePerNight) > 0;
                    const free = isFreeCancel(room);
                    const policyText = !free && policyOf(room)?.description;
                    return (
                      <article id={`room-${roomId}`} className={`hd-room ${selected ? 'is-selected' : ''}`} key={roomId}>
                        <div className="hd-room-media">
                          {roomImages.length > 0 ? (
                            <img
                              src={roomImages[imageIndex]}
                              alt={`${room.roomName} at ${hotel.hotelName}, photo ${imageIndex + 1} of ${roomImages.length}`}
                              loading="lazy"
                              onError={(event) => { event.currentTarget.hidden = true; }}
                            />
                          ) : (
                            <div className="hd-room-noimg">
                              <BedDouble size={28} />
                              <span>Photos coming soon</span>
                            </div>
                          )}
                          {roomImages.length > 1 && (
                            <>
                              <button
                                className="hd-room-nav previous"
                                type="button"
                                aria-label={`Previous ${room.roomName} photo`}
                                onClick={() => moveRoomImage(-1)}
                              >
                                <ChevronLeft size={16} />
                              </button>
                              <button
                                className="hd-room-nav next"
                                type="button"
                                aria-label={`Next ${room.roomName} photo`}
                                onClick={() => moveRoomImage(1)}
                              >
                                <ChevronRight size={16} />
                              </button>
                            </>
                          )}
                          {roomImages.length > 0 && (
                            <span className="hd-photo-count" aria-live="polite">{imageIndex + 1} / {roomImages.length}</span>
                          )}
                        </div>

                        <div className="hd-room-body">
                          <div className="hd-room-top">
                            <div className="hd-room-title-wrap">
                              <h3>{room.roomName}</h3>
                              {selected && (
                                <span className="hd-selected-pill"><Check size={11} /> Selected</span>
                              )}
                            </div>
                            {free && (
                              <span className="hd-free-cancel">
                                <CheckCircle2 size={13} /> Free Cancellation
                              </span>
                            )}
                          </div>
                          {room.roomDescription && <p className="hd-room-desc">{room.roomDescription}</p>}
                          {specs.length > 0 && (
                            <div className="hd-specs">
                              {specs.map((spec) => {
                                const SpecIcon = spec.Icon;
                                return (
                                  <span className="hd-spec-pill" key={spec.text}>
                                    <SpecIcon size={14} aria-hidden="true" />
                                    <span>{spec.text}</span>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {room.inclusions?.length > 0 && (
                            <p className="hd-room-inclusions">Includes: {room.inclusions.join(' · ')}</p>
                          )}
                          {(room.mealPlan || policyText) && (
                            <p className="hd-room-note">
                              {room.mealPlan && <span className="hd-meal">{room.mealPlan.replace(/_/g, ' ')}</span>}
                              {policyText && <span><ShieldCheck size={13} /> {policyText}</span>}
                            </p>
                          )}
                        </div>

                        <div className="hd-room-buy">
                          {live ? (
                            <div className="hd-price">
                              <span className="hd-price-main">
                                <b>{inr(room.pricePerNight)}</b>
                                <small>/ night</small>
                              </span>
                              <span>+ Taxes &amp; Fees</span>
                            </div>
                          ) : roomAvailabilityMatchesForm && room.available === false ? (
                            <div className="hd-price"><span className="hd-unavailable">Unavailable for these dates</span></div>
                          ) : Number(room.basePrice) > 0 ? (
                            <div className="hd-price">
                              <span className="hd-price-main">
                                <b>{inr(room.basePrice)}</b>
                                <small>/ night</small>
                              </span>
                              <span>Listed rate · + Taxes &amp; Fees</span>
                            </div>
                          ) : (
                            <div className="hd-price"><span>Choose dates for rates</span></div>
                          )}
                          {roomAvailabilityMatchesForm && room.available === true && Number.isFinite(room.roomsLeft) && room.roomsLeft <= 5 && (
                            <span className="hd-left">Only {room.roomsLeft} room{room.roomsLeft === 1 ? '' : 's'} left</span>
                          )}
                          <span className="hd-stepper-label">Rooms</span>
                          <div className="hd-stepper" role="group" aria-label={`Number of rooms for ${room.roomName}`}>
                            <button
                              type="button"
                              onClick={() => setRoomCount(roomId, stayForm.roomGuests.length - 1)}
                              disabled={stayForm.roomGuests.length <= 1}
                              aria-label="Fewer rooms"
                            >
                              <Minus size={14} />
                            </button>
                            <span aria-live="polite">{stayForm.roomGuests.length}</span>
                            <button
                              type="button"
                              onClick={() => setRoomCount(roomId, stayForm.roomGuests.length + 1)}
                              disabled={stayForm.roomGuests.length >= 4}
                              aria-label="More rooms"
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                          <button
                            type="button"
                            className={`hd-select-btn ${selected ? 'is-selected' : ''}`}
                            aria-pressed={selected}
                            onClick={() => selectRoom(roomId, { scroll: true })}
                          >
                            {selected ? <><Check size={15} /> Selected</> : <>Select Room <ArrowRight size={15} /></>}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="detail-no-rooms" role="status">No bookable room types are listed for this stay right now.</div>
              )}
            </section>

            {showAbout && (
              <section className="hd-section scroll-mt-[146px]" id="about" aria-labelledby="hd-about-title">
                <header className="hd-info-head">
                  <span className="hd-info-icon" aria-hidden="true"><Info size={20} /></span>
                  <div>
                    <span className="hd-eyebrow">A little about this place</span>
                    <h2 id="hd-about-title">About this property</h2>
                  </div>
                </header>
                {glanceFacts.length > 0 && (
                  <dl className="hd-glance-strip">
                    {glanceFacts.map((fact) => {
                      const FactIcon = fact.Icon;
                      return (
                        <div className="hd-glance-item" key={fact.key}>
                          <span className="hd-glance-icon" aria-hidden="true">
                            <FactIcon size={17} />
                          </span>
                          <div>
                            <dt>{fact.label}</dt>
                            <dd className="hd-tabular">{fact.value}</dd>
                          </div>
                        </div>
                      );
                    })}
                  </dl>
                )}
                {descriptionText && (
                  <>
                    <p className={`m-0 max-w-[68ch] text-[15px] leading-[1.8] text-body whitespace-pre-line ${aboutIsLong && !aboutExpanded ? 'line-clamp-5 overflow-hidden' : ''}`}>
                      {descriptionText}
                    </p>
                    {aboutIsLong && (
                      <button
                        className="mt-3 inline-flex items-center gap-1 border-0 bg-transparent p-0 text-[13.5px] font-bold text-[#c66a24] hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-navy"
                        type="button"
                        aria-expanded={aboutExpanded}
                        onClick={() => setAboutExpanded((expanded) => !expanded)}
                      >
                        {aboutExpanded ? 'Show less' : 'Read more'}
                      </button>
                    )}
                  </>
                )}
              </section>
            )}

            {propertyFeatures.length > 0 && (
              <section className="hd-section scroll-mt-[146px]" id="amenities" aria-labelledby="hd-amenities-title">
                <header className="hd-info-head">
                  <span className="hd-info-icon" aria-hidden="true"><Sparkles size={20} /></span>
                  <div>
                    <span className="hd-eyebrow">Thoughtful details</span>
                    <h2 id="hd-amenities-title">What this stay offers</h2>
                  </div>
                </header>
                <ul className="hd-amenities-list">
                  {(amenitiesExpanded ? propertyFeatures : propertyFeatures.slice(0, AMENITY_LIMIT)).map((feature) => {
                    const FeatureIcon = iconFor(feature);
                    return (
                      <li className="hd-amenity-row" key={feature}>
                        <span className="hd-amenity-row-icon" aria-hidden="true">
                          <FeatureIcon size={17} />
                        </span>
                        <span className="truncate">{feature}</span>
                      </li>
                    );
                  })}
                </ul>
                {propertyFeatures.length > AMENITY_LIMIT && (
                  <button
                    className="mt-5 inline-flex h-10 items-center rounded-full border border-[#e3e8ee] bg-[#f6f8fb] px-5 text-[13px] font-semibold text-navy transition hover:border-navy hover:bg-navy hover:text-white"
                    type="button"
                    aria-expanded={amenitiesExpanded}
                    onClick={() => setAmenitiesExpanded((expanded) => !expanded)}
                  >
                    {amenitiesExpanded ? 'Show fewer amenities' : `Show all ${propertyFeatures.length} amenities`}
                  </button>
                )}
              </section>
            )}

            {hotel && (
              <section className="hd-section scroll-mt-[146px]" id="policies" aria-labelledby="hd-policies-title">
                <header className="hd-info-head">
                  <span className="hd-info-icon" aria-hidden="true"><BadgeCheck size={20} /></span>
                  <div>
                    <span className="hd-eyebrow">The little details</span>
                    <h2 id="hd-policies-title">Before you arrive</h2>
                  </div>
                </header>
                <article className="hd-privacy-row">
                  <h3 className="m-0 font-sans">
                    <button
                      className="hd-privacy-trigger focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-navy"
                      type="button"
                      aria-expanded={privacyPolicyExpanded}
                      aria-controls="hotel-privacy-policy-content"
                      onClick={() => setPrivacyPolicyExpanded((expanded) => !expanded)}
                    >
                      <span>Hotel Privacy Policy</span>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        className={`shrink-0 text-navy transition-transform duration-200 ${privacyPolicyExpanded ? 'rotate-180' : ''}`}
                      />
                    </button>
                  </h3>
                  {privacyPolicyExpanded && (
                    <div id="hotel-privacy-policy-content" className="pb-4 pt-1">
                      {hotel.privacyPolicy?.content
                        ? <p className="m-0 whitespace-pre-wrap break-words text-[13.5px] leading-[1.65] text-navy">{hotel.privacyPolicy.content}</p>
                        : <p className="m-0 text-[13.5px] leading-[1.55] text-slate-600">This property has not published an approved Privacy Policy yet.</p>}
                    </div>
                  )}
                </article>
                <div className="hd-rules-grid">
                  {arrivalFacts.map((fact) => {
                    const PolicyIcon = fact.Icon;
                    return (
                      <div
                        key={fact.key}
                        className={`hd-rule-item ${fact.tone === 'good' ? 'is-good' : ''} ${fact.wide ? 'is-wide' : ''}`}
                      >
                        <span className="hd-rule-icon" aria-hidden="true">
                          <PolicyIcon size={17} />
                        </span>
                        <div className="min-w-0">
                          <small className="mb-0.5 block text-[10.5px] font-bold uppercase tracking-[0.08em] text-slate-500">
                            {fact.label}
                          </small>
                          <p className="m-0 text-[13.5px] leading-[1.55] text-navy break-words">{fact.text}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>

          <aside className="hd-aside" ref={summaryRef} id="booking-summary">
            <div className="hd-summary">
              <div className="hd-summary-head">
                <span className="hd-summary-head-title">
                  <CalendarDays size={19} /> Booking Summary
                </span>
              </div>
              <div className="hd-summary-body">
                <div className="hd-summary-hotel">
                  {images[0] && (
                    <img src={images[0]} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />
                  )}
                  <div className="min-w-0">
                    <strong className="truncate">{hotel.hotelName}</strong>
                    {hotel.averageRating > 0 && (
                      <span className="hd-summary-rating">
                        <Star size={13} fill="currentColor" /> {Number(hotel.averageRating).toFixed(1)}
                        {hotel.totalReviews > 0 ? ` (${hotel.totalReviews} reviews)` : ''}
                      </span>
                    )}
                  </div>
                </div>

                {!showStayForm && (
                  <>
                    <div className="hd-dates-grid">
                      <div className="hd-date-tile">
                        <span>Check-in</span>
                        <strong>{prettyDate(stayForm.checkIn)}</strong>
                      </div>
                      <div className="hd-date-tile">
                        <span>Check-out</span>
                        <strong>{prettyDate(stayForm.checkOut)}</strong>
                      </div>
                    </div>

                    <RoomGuestSelector
                      compact
                      roomGuests={stayForm.roomGuests}
                      onChange={updateRoomGuests}
                    />

                    <button type="button" className="hd-edit-btn" onClick={() => setEditStay(true)}>
                      <Pencil size={13} /> Change dates
                    </button>
                  </>
                )}

                {showStayForm && (
                  <form className="hd-stay-form" onSubmit={checkAvailability}>
                    <label>
                      Check in
                      <span className="hd-input">
                        <CalendarDays size={16} aria-hidden="true" />
                        <input
                          ref={checkInRef}
                          type="date"
                          min={todayISO()}
                          value={stayForm.checkIn}
                          onClick={(event) => openDatePicker(event.currentTarget)}
                          onChange={(event) => {
                            const checkIn = event.target.value;
                            setStayForm((current) => ({
                              ...current,
                              checkIn,
                              checkOut: current.checkOut && current.checkOut <= checkIn ? '' : current.checkOut,
                            }));
                            if (checkOutRef.current) checkOutRef.current.min = dayAfter(checkIn);
                            openDatePicker(checkOutRef.current);
                          }}
                        />
                      </span>
                    </label>
                    <label>
                      Check out
                      <span className="hd-input">
                        <CalendarDays size={16} aria-hidden="true" />
                        <input
                          ref={checkOutRef}
                          type="date"
                          min={stayForm.checkIn ? dayAfter(stayForm.checkIn) : addDays(1)}
                          value={stayForm.checkOut}
                          onClick={(event) => openDatePicker(event.currentTarget)}
                          onChange={(event) => setStayForm((current) => ({ ...current, checkOut: event.target.value }))}
                        />
                      </span>
                    </label>
                    <RoomGuestSelector
                      compact
                      roomGuests={stayForm.roomGuests}
                      onChange={updateRoomGuests}
                    />
                    <button className="hd-outline-btn" type="submit">
                      <Search size={15} /> Check availability
                    </button>
                  </form>
                )}

                <section className="hd-quote" aria-live="polite" aria-label="Live booking quote">
                  {selectedRoom && <h3>{selectedRoom.roomName}</h3>}
                  {!quotePayload && <p className="hd-hint">Choose your dates to see a live quote for this room.</p>}
                  {quoteLoading && <p className="hd-hint" role="status">Checking current price and availability…</p>}
                  {quoteError && !quoteLoading && <p className="hd-error" role="status">{quoteError}</p>}
                  {displayedQuote && !quoteLoading && (
                    <dl>
                      <div>
                        <dt>
                          Room Charges{' '}
                          <small>
                            ({displayedQuote.rooms || displayedQuote.roomQuantity || 1} room × {displayedQuote.nights || 1} night{(displayedQuote.nights || 1) === 1 ? '' : 's'})
                          </small>
                        </dt>
                        <dd>{inr(quoteRoomCharges)}</dd>
                      </div>
                      {displayedQuote.extraGuestCharges > 0 && (
                        <div>
                          <dt>Extra guest charges</dt>
                          <dd>{inr(displayedQuote.extraGuestCharges)}</dd>
                        </div>
                      )}
                      {displayedQuote.discount > 0 && (
                        <div className="hd-discount">
                          <dt>Coupon discount{displayedQuote.coupon?.code ? ` (${displayedQuote.coupon.code})` : ''}</dt>
                          <dd>-{inr(displayedQuote.discount)}</dd>
                        </div>
                      )}
                      <div>
                        <dt>Taxes &amp; Fees</dt>
                        <dd>{inr(displayedQuote.taxes ?? 0)}</dd>
                      </div>
                      <div className="hd-total">
                        <dt>Total Amount</dt>
                        <dd>{inr(displayedQuote.totalAmount)}</dd>
                      </div>
                    </dl>
                  )}
                </section>

                <button
                  type="button"
                  className="hd-book-btn"
                  onClick={continueToCheckout}
                  disabled={!displayedQuote || quoteLoading}
                >
                  <Lock size={16} /> Proceed to Book <ArrowRight size={16} />
                </button>
                {hotel.instantBooking && (
                  <span className="hd-instant"><Check size={14} /> Instant booking available</span>
                )}
                <small className="hd-note">Price and availability are checked again at checkout.</small>
              </div>
              <div className="hd-secure">
                <ShieldCheck size={24} />
                <div>
                  <strong>100% Secure Booking</strong>
                  <span>Your details are encrypted and protected</span>
                </div>
              </div>
            </div>

            <div className="hd-good">
              <h3>Good to Know</h3>
              <ul>
                {hotel.checkInTime && <li><Check size={15} /> Check-in: {hotel.checkInTime}</li>}
                {hotel.checkOutTime && <li><Check size={15} /> Check-out: {hotel.checkOutTime}</li>}
                {hotel.cancellationPolicy?.type === 'free' && (
                  <li>
                    <Check size={15} />{' '}
                    {hotelFreeHours ? `Free Cancellation up to ${hotelFreeHours} hrs before check-in` : 'Free Cancellation available'}
                  </li>
                )}
                {!hotel.checkInTime && !hotel.checkOutTime && hotel.cancellationPolicy?.type !== 'free' && (
                  <li className="hd-muted"><Clock3 size={15} /> Stay timings will be confirmed at booking.</li>
                )}
              </ul>
            </div>
          </aside>
        </div>

        <div className="hd-location mt-9 scroll-mt-[146px]" id="location">
          <NearbyPlaces latitude={hotel.latitude} longitude={hotel.longitude} hotelName={hotel.hotelName} />
          <ExploreDestination city={hotel.city} latitude={hotel.latitude} longitude={hotel.longitude} />
        </div>

        {reviews.length > 0 && (
          <section className="hd-section hd-reviews mt-10 scroll-mt-[146px]" id="reviews" aria-labelledby="hd-reviews-title">
            <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="hd-info-head mb-0">
                <span className="hd-info-icon" aria-hidden="true"><Star size={20} /></span>
                <div>
                  <span className="hd-eyebrow">Words from guests</span>
                  <h2 id="hd-reviews-title">Guest reviews</h2>
                </div>
              </div>
              {hotel.averageRating > 0 && (
                <div className="flex items-center gap-3 rounded-[14px] border border-[#e3e8ee] bg-[#f6f8fb] px-4 py-2">
                  <b className="font-serif text-[28px] leading-none text-navy hd-tabular">{Number(hotel.averageRating).toFixed(1)}</b>
                  <div>
                    <StarRating count={hotel.averageRating / 2} size={13} />
                    {hotel.totalReviews > 0 && (
                      <small className="block text-[12px] text-slate-500">
                        {hotel.totalReviews} verified review{hotel.totalReviews === 1 ? '' : 's'}
                      </small>
                    )}
                  </div>
                </div>
              )}
            </header>

            <div className="hdp-reviews">
              <aside className="hdp-breakdown" aria-label="Rating breakdown">
                <b>{Number(hotel.averageRating || 0).toFixed(1)}</b>
                <strong>{ratingLabel(Number(hotel.averageRating || 0))}</strong>
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = reviews.filter((review) => Math.round(review.rating) === star).length;
                  return (
                    <div key={star} className="hdp-bar">
                      <span>{star} ★</span>
                      <i><u style={{ width: `${(count / reviews.length) * 100}%` }} /></i>
                      <span>{count}</span>
                    </div>
                  );
                })}
                <small>Breakdown of the {reviews.length} review{reviews.length === 1 ? '' : 's'} shown here</small>
                {Object.keys(hotel.categoryRatings || {}).length > 0 && (
                  <div className="hdp-category-scores">
                    {Object.entries(hotel.categoryRatings || {}).map(([name, score]) => (
                      <div key={name} className="hdp-category-score-row">
                        <span>{name}</span>
                        <b>{Number(score).toFixed(1)} / 5</b>
                      </div>
                    ))}
                  </div>
                )}
              </aside>

              <div className="hdp-review-feed">
                <div className="hdp-review-toolbar">
                  <span>Showing {Math.min(reviewCount, reviews.length)} of {reviews.length} reviews</span>
                  <select
                    aria-label="Sort reviews"
                    className="h-9 rounded-full border border-[#e3e8ee] bg-[#f6f8fb] px-4 text-[12.5px] font-semibold text-navy"
                    value={reviewSort}
                    onChange={(event) => { setReviewSort(event.target.value); setReviewCount(4); }}
                  >
                    <option value="recent">Most recent</option>
                    <option value="high">Highest rated</option>
                    <option value="low">Lowest rated</option>
                  </select>
                </div>

                <div className="hdp-review-list">
                  {sortReviews(reviews, reviewSort).slice(0, reviewCount).map((review) => (
                    <article className="hdp-review-item flex flex-col gap-2.5" key={review.id}>
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-3">
                          <span
                            className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-[#f5d88e] bg-navy font-bold text-[#f5b731]"
                            aria-hidden="true"
                          >
                            {initialOf(review.author?.name)}
                          </span>
                          <div>
                            <strong className="block text-[14px] font-semibold text-navy">
                              {review.author?.name || 'Guest'}
                            </strong>
                            <small className="mt-px block text-[12px] text-slate-500">
                              {review.verifiedStay && (
                                <span className="inline-flex items-center gap-1 font-semibold text-[#167a42]">
                                  <BadgeCheck size={13} /> Verified stay
                                </span>
                              )}
                              {review.verifiedStay && reviewDate(review.createdAt) && ' · '}
                              {reviewDate(review.createdAt)}
                            </small>
                          </div>
                        </div>
                        <StarRating count={review.rating} size={13} />
                      </div>
                      {review.title && (
                        <h3 className="mt-0.5 mb-0 font-serif text-[17px] font-bold text-navy">{review.title}</h3>
                      )}
                      {review.comment && (
                        <p className="m-0 text-[13.5px] leading-[1.7] text-body">{review.comment}</p>
                      )}
                    </article>
                  ))}
                </div>

                {reviewCount < reviews.length && (
                  <button
                    type="button"
                    className="justify-self-center rounded-full border border-navy bg-white px-6 py-2.5 text-[13px] font-semibold text-navy transition hover:bg-navy hover:text-white"
                    onClick={() => setReviewCount(reviewCount + 4)}
                  >
                    Load more reviews
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {hotel.similarHotels?.length > 0 && (
          <section className="hd-section mt-10" aria-labelledby="hd-similar-title">
            <header className="hd-info-head mb-5">
              <span className="hd-info-icon" aria-hidden="true"><Building2 size={20} /></span>
              <div>
                <span className="hd-eyebrow">Continue exploring</span>
                <h2 id="hd-similar-title">Similar stays in {hotel.city}</h2>
              </div>
            </header>
            <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-1">
              {hotel.similarHotels.map((item) => (
                <HotelCard key={item.id} hotel={item} searchParams={searchParams.toString()} />
              ))}
            </div>
          </section>
        )}

        <div className="hd-mobilebar" aria-label="Booking shortcut">
          <div>
            <small>{selectedRoom?.roomName || 'Choose a room'}</small>
            <strong>{displayedQuote ? inr(displayedQuote.totalAmount) : 'See live price'}</strong>
          </div>
          <button type="button" onClick={displayedQuote ? continueToCheckout : focusBookingForm}>
            {displayedQuote ? 'Proceed to Book' : 'Choose dates'}
          </button>
        </div>
      </article>
    </>
  );
}