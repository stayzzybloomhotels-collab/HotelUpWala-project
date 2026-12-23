import {
  ArrowLeft, ArrowRight, Baby, BadgeCheck, Bath, BedDouble, Building2, CalendarDays, Car, Check, CheckCircle2,
  ChevronLeft, ChevronRight, Cigarette, Clock3, Coffee, ConciergeBell, Copy, Dumbbell, Fan, Flame, Heart, Home, Info,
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
import '../../styles/customer/hotel-details.css';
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
  if (score >= 4.5) return 'Excellent';
  if (score >= 4) return 'Very good';
  if (score >= 3) return 'Good';
  return 'Fair';
}

const initialOf = (name = '') => (String(name).trim().charAt(0) || 'G').toUpperCase();
const ABOUT_LIMIT = 360;
const AMENITY_LIMIT = 12;

export default function HotelDetailPage() {
  const { idOrSlug } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const auth = useAuth('customer');
  const checkInRef = useRef(null);
  const checkOutRef = useRef(null);
  const summaryRef = useRef(null);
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
  const [roomImageIndexes, setRoomImageIndexes] = useState({});
  const [editStay, setEditStay] = useState(false);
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
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const [hotelData, reviewData] = await Promise.all([
        publicApi.hotelDetails(idOrSlug, detailParams),
        publicApi.hotelReviews(idOrSlug, { page: 1, limit: 6 }).catch(() => ({ data: [] })),
      ]);
      setHotel(hotelData);
      setSelectedRoomId((current) => hotelData.rooms?.some((room) => roomIdOf(room) === current)
        ? current
        : roomIdOf(hotelData.rooms?.[0]));
      setReviews(reviewData.data || []);
    } catch (err) {
      setError(extractError(err, 'This stay could not be found.'));
      setNotFound(err?.response?.status === 404);
    } finally {
      setLoading(false);
    }
  }, [detailParams, idOrSlug]);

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
    setStayForm((current) => {
      const base = current.roomGuests;
      const next = base.slice(0, count);
      while (next.length < count) next.push({ ...(base[base.length - 1] || { adults: 2, children: 0 }) });
      return isValidRoomGuests(next) ? { ...current, roomGuests: next } : current;
    });
  };

  const jumpToRoom = (roomId) => {
    setSelectedRoomId(roomId);
    document.getElementById(`room-${roomId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  if (loading) return <PageLoader message="Opening the details of this stay..." />;
  if (error) return <><SeoHead seo={notFound ? hotelNotFoundSeo(idOrSlug) : undefined} /><section className="wrap page-section"><Link className="subtle-link" to="/hotels"><ArrowLeft size={16} /> Back to stays</Link><ErrorState message={error} onRetry={load} /></section></>;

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
  const guestTotals = getRoomGuestTotals(stayForm.roomGuests);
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
    hotel.averageRating > 0 && { key: 'rating', Icon: Heart, label: 'Guest rating', value: `${Number(hotel.averageRating).toFixed(1)} / 5` },
    hotel.rooms?.length > 0 && { key: 'rooms', Icon: BedDouble, label: 'Room types', value: String(hotel.rooms.length) },
  ].filter(Boolean);
  const arrivalFacts = [
    hotel.checkInTime && { key: 'check-in', Icon: LogIn, label: 'Check-in', text: hotel.checkInTime },
    hotel.checkOutTime && { key: 'check-out', Icon: LogOut, label: 'Check-out', text: hotel.checkOutTime },
    hotel.policies?.idRequired && { key: 'id', Icon: BadgeCheck, label: 'ID proof', text: 'Photo identification required' },
    textOf(hotel.policies?.childPolicy) && { key: 'child', Icon: Baby, label: 'Children', text: textOf(hotel.policies.childPolicy), wide: true },
    textOf(hotel.policies?.extraBedPolicy) && { key: 'extra-bed', Icon: BedDouble, label: 'Extra beds', text: textOf(hotel.policies.extraBedPolicy), wide: true },
    hotel.policies?.smokingAllowed === true && { key: 'smoking', Icon: Cigarette, label: 'Smoking', text: 'Smoking allowed' },
    textOf(hotel.policies?.other) && { key: 'other', Icon: Info, label: 'Good to know', text: textOf(hotel.policies.other), wide: true },
    textOf(hotel.cancellationPolicy?.description) && {
      key: 'cancellation',
      Icon: ShieldCheck,
      label: 'Cancellation',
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
    <article className="wrap hd-page pt-[18px] pb-24 text-body max-[640px]:pt-3">
      <nav className="hd-breadcrumb mb-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-slate-500" aria-label="Breadcrumb">
        <Link to="/" aria-label="Home"><Home size={14} /></Link><ChevronRight size={13} aria-hidden="true" />
        <Link to="/hotels">Hotels</Link><ChevronRight size={13} aria-hidden="true" />
        <span aria-current="page">{hotel.hotelName}</span>
      </nav>

      <header className="hd-heading mb-4 flex items-end justify-between gap-5 max-[820px]:flex-col max-[820px]:items-stretch max-[820px]:gap-3">
        <div className="hd-heading-main min-w-0">
          {(categoryLabel || hotel.instantBooking || hotel.cancellationPolicy?.type === 'free') && (
            <div className="hd-tags mb-1.5 flex flex-wrap gap-2">
              {categoryLabel && <span className="hd-tag is-type inline-flex h-[26px] items-center gap-1 rounded-full px-[11px] text-[11.5px] font-bold uppercase tracking-[0.04em]">{categoryLabel}</span>}
              {hotel.instantBooking && <span className="hd-tag is-good inline-flex h-[26px] items-center gap-1 rounded-full px-[11px] text-[11.5px] font-bold uppercase tracking-[0.04em]"><Zap size={12} /> Instant booking</span>}
              {hotel.cancellationPolicy?.type === 'free' && <span className="hd-tag is-good inline-flex h-[26px] items-center gap-1 rounded-full px-[11px] text-[11.5px] font-bold uppercase tracking-[0.04em]"><CheckCircle2 size={12} /> Free cancellation</span>}
            </div>
          )}
          <h1 className="mt-1 mb-1.5 text-[clamp(26px,3.4vw,38px)] leading-[1.15] font-bold text-navy">{hotel.hotelName}</h1>
          {(hotel.starRating > 0 || hotel.averageRating > 0 || shortLocation) && (
            <div className="hd-rating-row mb-2.5 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-2.5">
              {hotel.starRating > 0 && <StarRating count={hotel.starRating} size={16} />}
              {hotel.averageRating > 0 && (
                <span className="hd-score inline-flex items-center gap-2">
                  <b className="rounded-lg bg-[#f5b731] px-[9px] py-[3px] text-[14px] text-navy">{Number(hotel.averageRating).toFixed(1)}</b>
                  <span className="text-[13.5px] font-bold text-navy">{ratingLabel(Number(hotel.averageRating))}</span>
                </span>
              )}
              {hotel.totalReviews > 0 && (
                reviews.length > 0
                  ? <button type="button" className="hd-review-link border-0 bg-transparent p-0 text-[13.5px] font-medium underline underline-offset-[3px]" onClick={scrollToReviews}>{hotel.totalReviews} review{hotel.totalReviews === 1 ? '' : 's'}</button>
                  : <span className="hd-review-count">{hotel.totalReviews} review{hotel.totalReviews === 1 ? '' : 's'}</span>
              )}
              {shortLocation && <span className="hd-place-chip inline-flex h-7 items-center gap-1 rounded-full border border-[#e3e8ee] bg-white px-[11px] text-[12.5px] font-semibold text-navy"><MapPin size={13} className="text-[#e8821a]" /> {shortLocation}</span>}
            </div>
          )}
          {address && (
            <div className="hd-address-block grid max-w-[760px] gap-2">
              <p className="hd-address flex items-start gap-[7px] text-[14px] leading-[1.55] text-body"><MapPin size={15} aria-hidden="true" className="mt-[3px] shrink-0 text-[#e8821a]" /><span>{address}</span></p>
              <div className="hd-address-actions flex flex-wrap gap-2">
                {mapLink && <a className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e3e8ee] bg-white px-[13px] text-[12.5px] font-semibold text-navy" href={mapLink} target="_blank" rel="noopener noreferrer"><Navigation size={13} /> View on map</a>}
                <button className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#e3e8ee] bg-white px-[13px] text-[12.5px] font-semibold text-navy" type="button" onClick={copyAddress}><Copy size={13} /> Copy address</button>
              </div>
            </div>
          )}
        </div>
        <div className="hd-heading-actions flex flex-wrap gap-2.5 max-[640px]:w-full">
          <button type="button" className={`hd-pill-btn inline-flex h-[42px] items-center justify-center gap-2 rounded-full border border-[#e3e8ee] bg-white px-[18px] text-[13.5px] font-medium text-navy shadow-sm max-[640px]:flex-1 ${wishlisted ? 'on' : ''}`} onClick={toggleWishlist} disabled={wishlistBusy}>
            <Heart size={16} fill={wishlisted ? 'currentColor' : 'none'} /> {wishlisted ? 'Saved to Wishlist' : 'Add to Wishlist'}
          </button>
          <button type="button" className="hd-pill-btn inline-flex h-[42px] items-center justify-center gap-2 rounded-full border border-[#e3e8ee] bg-white px-[18px] text-[13.5px] font-medium text-navy shadow-sm max-[640px]:flex-1" onClick={shareHotel}><Share2 size={16} /> Share</button>
        </div>
      </header>

      <HotelGallery images={images} hotelName={hotel.hotelName} />

      <section className="hd-facts mt-[18px] grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-[18px] max-[1100px]:grid-cols-1" aria-label="Hotel highlights and room categories">
        <div className="hd-card hd-highlights rounded-[18px] border border-[#e3e8ee] bg-white shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)]">
          <h2 className="flex items-center gap-2"><Star size={18} fill="currentColor" className="text-[#f5b731]" /> Hotel Highlights</h2>
          {hotelHighlights.length > 0 ? (
            <ul className="grid grid-cols-2 gap-[10px] max-[640px]:grid-cols-1">
              {hotelHighlights.slice(0, 8).map((highlight) => {
                const Icon = iconFor(highlight);
                return <li className="flex items-start gap-2 rounded-[10px] border-0 bg-[#f6f8fb] px-3 py-[9px] leading-[1.4]" key={highlight}><Icon size={17} className="mt-[1px] text-[#2563a8]" /> {highlight}</li>;
              })}
            </ul>
          ) : <p className="hd-muted">No highlights have been listed for this stay yet.</p>}
        </div>
        {hotel.rooms?.length > 0 && (
          <div className="hd-card hd-categories rounded-[18px] border border-[#e3e8ee] bg-white shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)]">
            <h2 className="flex items-center gap-2"><BedDouble size={18} className="text-[#f5b731]" /> Choose Room Category</h2>
            <div className="hd-category-pills flex flex-wrap gap-2.5" role="group" aria-label="Select a room type">
              {hotel.rooms.map((room) => {
                const active = roomIdOf(room) === selectedRoomId;
                return (
                  <button type="button" key={roomIdOf(room)} className={`relative inline-flex h-11 items-center gap-2 rounded-full border border-transparent px-5 text-[13.5px] font-medium text-navy max-[640px]:h-10 max-[640px]:px-4 ${active ? 'active bg-navy text-white' : 'bg-[#f6f8fb]'}`} aria-pressed={active} onClick={() => jumpToRoom(roomIdOf(room))}>
                    <BedDouble size={17} /> {room.roomName}
                    {active && <span className="hd-pill-check"><Check size={11} strokeWidth={3} /></span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <div className="hd-columns mt-[30px] grid grid-cols-[minmax(0,1fr)_360px] items-start gap-7 max-[1180px]:grid-cols-[minmax(0,1fr)_330px] max-[1180px]:gap-[22px] max-[1100px]:grid-cols-1">
        <div className="hd-main min-w-0 [&>*+*]:mt-[22px]">
          <section id="rooms" className="hd-rooms-section scroll-mt-[140px]" aria-labelledby="hd-rooms-title">
            <div className="hd-section-head">
              <BedDouble size={30} />
              <div>
                <h2 id="hd-rooms-title">Choose Your Room</h2>
                <p>Comfortable rooms for a perfect stay</p>
              </div>
            </div>
            {hotel.rooms?.length > 0 ? (
              <div className="hd-room-list rounded-[16px] border border-[#e3e8ee] bg-white shadow-[0_2px_10px_rgba(16,42,67,.05)] overflow-hidden">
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
                  ].filter(Boolean);
                  const live = roomAvailabilityMatchesForm && room.available && Number(room.pricePerNight) > 0;
                  const free = isFreeCancel(room);
                  const policyText = !free && policyOf(room)?.description;
                  return (
                    <article id={`room-${roomId}`} className={`hd-room ${selected ? 'is-selected bg-[#fffaf0] shadow-[inset_4px_0_0_#f5b731]' : ''}`} key={roomId}>
                      <div className="hd-room-media">
                        {roomImages.length > 0
                          ? <img src={roomImages[imageIndex]} alt={`${room.roomName} at ${hotel.hotelName}, photo ${imageIndex + 1} of ${roomImages.length}`} loading="lazy" onError={(event) => { event.currentTarget.hidden = true; }} />
                          : <div className="hd-room-noimg"><BedDouble size={30} /><span>Photos coming soon</span></div>}
                        {roomImages.length > 1 && (
                          <>
                            <button className="hd-room-nav previous" type="button" aria-label={`Previous ${room.roomName} photo`} onClick={() => moveRoomImage(-1)}><ChevronLeft size={16} /></button>
                            <button className="hd-room-nav next" type="button" aria-label={`Next ${room.roomName} photo`} onClick={() => moveRoomImage(1)}><ChevronRight size={16} /></button>
                          </>
                        )}
                        {roomImages.length > 0 && <span className="hd-photo-count" aria-live="polite">{imageIndex + 1} / {roomImages.length}</span>}
                      </div>

                      <div className="hd-room-body">
                        <div className="hd-room-top">
                          <h3>{room.roomName}</h3>
                          {free && <span className="hd-free-cancel"><CheckCircle2 size={14} /> Free Cancellation</span>}
                        </div>
                        {room.roomDescription && <p className="hd-room-desc">{room.roomDescription}</p>}
                        <div className="hd-specs">
                          {specs.length > 0 && <ul>{specs.map(({ Icon, text }) => <li key={text}><Icon size={15} /> {text}</li>)}</ul>}
                          {roomAmenities.length > 0 && <ul>{roomAmenities.map((amenity) => { const Icon = iconFor(amenity); return <li key={amenity}><Icon size={15} /> {amenity}</li>; })}</ul>}
                        </div>
                        {(room.mealPlan || policyText) && (
                          <p className="hd-room-note">
                            {room.mealPlan && <span className="hd-meal">{room.mealPlan.replace(/_/g, ' ')}</span>}
                            {policyText && <span><ShieldCheck size={13} /> {policyText}</span>}
                          </p>
                        )}
                      </div>

                      <div className="hd-room-buy">
                        {live ? (
                          <div className="hd-price"><b>{inr(room.pricePerNight)}</b><small> / night</small><span>+ Taxes &amp; Fees</span></div>
                        ) : roomAvailabilityMatchesForm && room.available === false ? (
                          <div className="hd-price"><span className="hd-unavailable">Unavailable for these dates</span></div>
                        ) : Number(room.basePrice) > 0 ? (
                          <div className="hd-price"><b>{inr(room.basePrice)}</b><small> / night</small><span>Listed rate · + Taxes &amp; Fees</span></div>
                        ) : (
                          <div className="hd-price"><span>Choose dates for rates</span></div>
                        )}
                        {roomAvailabilityMatchesForm && room.available === true && Number.isFinite(room.roomsLeft) && room.roomsLeft <= 5 && (
                          <span className="hd-left">Only {room.roomsLeft} room{room.roomsLeft === 1 ? '' : 's'} left</span>
                        )}
                        <span className="hd-stepper-label">Rooms</span>
                        <div className="hd-stepper" role="group" aria-label={`Number of rooms for ${room.roomName}`}>
                          <button type="button" onClick={() => setRoomCount(roomId, stayForm.roomGuests.length - 1)} disabled={stayForm.roomGuests.length <= 1} aria-label="Fewer rooms"><Minus size={15} /></button>
                          <span aria-live="polite">{stayForm.roomGuests.length}</span>
                          <button type="button" onClick={() => setRoomCount(roomId, stayForm.roomGuests.length + 1)} disabled={stayForm.roomGuests.length >= 4} aria-label="More rooms"><Plus size={15} /></button>
                        </div>
                        <button
                          type="button"
                          className={`hd-select-btn ${selected ? 'is-selected' : ''}`}
                          aria-pressed={selected}
                          onClick={() => selectRoom(roomId, { scroll: true })}
                        >
                          {selected ? <><Check size={16} /> Selected</> : <>Select Room <ArrowRight size={16} /></>}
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
            <section className="hd-info scroll-mt-[140px] rounded-[18px] border border-[#e3e8ee] bg-white p-6 shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)] max-[640px]:p-4" id="about" aria-labelledby="hd-about-title">
              <header className="hd-info-head mb-[18px] flex items-center gap-[14px]">
                <span className="hd-info-icon grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#fff1c9] to-[#ffe29a] text-[#8a5a06]"><Info size={20} /></span>
                <div>
                  <span className="hd-eyebrow mb-0.5 block text-[11px] font-bold uppercase tracking-[.12em] text-[#e8821a]">A little about this place</span>
                  <h2 className="m-0 text-[23px] leading-[1.2] text-navy max-[640px]:text-[20px]" id="hd-about-title">About this property</h2>
                </div>
              </header>
              {glanceFacts.length > 0 && (
                <dl className="hd-glance mb-[18px] grid grid-cols-4 gap-2.5 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-2">
                  {glanceFacts.map(({ key, Icon, label, value }) => (
                    <div className="grid gap-0.5 rounded-[14px] bg-[#f6f8fb] px-[14px] py-3" key={key}><Icon className="mb-1 text-[#2563a8]" size={18} aria-hidden="true" /><dt className="text-[11px] font-bold uppercase tracking-[.08em] text-slate-500">{label}</dt><dd className="m-0 text-[14.5px] font-semibold text-navy capitalize break-words">{value}</dd></div>
                  ))}
                </dl>
              )}
              {descriptionText && (
                <>
                  <p className={`hd-about-text m-0 text-[14.5px] leading-[1.8] text-body whitespace-pre-line ${aboutIsLong && !aboutExpanded ? 'is-clamped line-clamp-5 overflow-hidden' : ''}`}>{descriptionText}</p>
                  {aboutIsLong && (
                    <button className="hd-link-btn mt-3 inline-flex items-center border-0 bg-transparent p-0 text-[13.5px] font-bold text-[#c66a24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-navy" type="button" aria-expanded={aboutExpanded} onClick={() => setAboutExpanded((expanded) => !expanded)}>
                      {aboutExpanded ? 'Show less' : 'Read more'}
                    </button>
                  )}
                </>
              )}
            </section>
          )}

          {propertyFeatures.length > 0 && (
            <section className="hd-info scroll-mt-[140px] rounded-[18px] border border-[#e3e8ee] bg-white p-6 shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)] max-[640px]:p-4" id="amenities" aria-labelledby="hd-amenities-title">
              <header className="hd-info-head mb-[18px] flex items-center gap-[14px]">
                <span className="hd-info-icon grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#fff1c9] to-[#ffe29a] text-[#8a5a06]"><Sparkles size={20} /></span>
                <div>
                  <span className="hd-eyebrow mb-0.5 block text-[11px] font-bold uppercase tracking-[.12em] text-[#e8821a]">Thoughtful details</span>
                  <h2 className="m-0 text-[23px] leading-[1.2] text-navy max-[640px]:text-[20px]" id="hd-amenities-title">What this stay offers</h2>
                </div>
              </header>
              <ul className="hd-amenity-grid grid list-none grid-cols-3 gap-2.5 p-0 max-[640px]:grid-cols-2">
                {(amenitiesExpanded ? propertyFeatures : propertyFeatures.slice(0, AMENITY_LIMIT)).map((feature) => {
                  const FeatureIcon = iconFor(feature);
                  return <li className="flex min-w-0 items-center gap-2.5 rounded-[14px] border border-[#e3e8ee] bg-white px-3 py-2.5 text-[13.5px] font-medium text-navy transition hover:border-[#f0cf84] hover:bg-[#fffaf0] max-[640px]:px-2.5 max-[640px]:py-[9px] max-[640px]:text-[13px]" key={feature}><span className="hd-amenity-icon grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[10px] bg-[#eaf2fb] text-[#2563a8]"><FeatureIcon size={17} /></span>{feature}</li>;
                })}
              </ul>
              {propertyFeatures.length > AMENITY_LIMIT && (
                <button className="hd-link-btn mt-3 inline-flex items-center border-0 bg-transparent p-0 text-[13.5px] font-bold text-[#c66a24] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-navy" type="button" aria-expanded={amenitiesExpanded} onClick={() => setAmenitiesExpanded((expanded) => !expanded)}>
                  {amenitiesExpanded ? 'Show fewer amenities' : `Show all ${propertyFeatures.length} amenities`}
                </button>
              )}
            </section>
          )}

          {arrivalFacts.length > 0 && (
            <section className="hd-info scroll-mt-[140px] rounded-[18px] border border-[#e3e8ee] bg-white p-6 shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)] max-[640px]:p-4" id="policies" aria-labelledby="hd-policies-title">
              <header className="hd-info-head mb-[18px] flex items-center gap-[14px]">
                <span className="hd-info-icon grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-gradient-to-br from-[#fff1c9] to-[#ffe29a] text-[#8a5a06]"><BadgeCheck size={20} /></span>
                <div>
                  <span className="hd-eyebrow mb-0.5 block text-[11px] font-bold uppercase tracking-[.12em] text-[#e8821a]">The little details</span>
                  <h2 className="m-0 text-[23px] leading-[1.2] text-navy max-[640px]:text-[20px]" id="hd-policies-title">Before you arrive</h2>
                </div>
              </header>
              <div className="hd-policy-grid grid grid-cols-2 gap-3 max-[640px]:grid-cols-1">
                {arrivalFacts.map(({ key, Icon, label, text, tone, wide }) => (
                  <div key={key} className={`hd-policy flex items-start gap-3 rounded-[14px] border border-[#e3e8ee] bg-[#f6f8fb] p-[14px] ${tone ? `is-${tone}` : ''} ${wide ? 'is-wide col-span-full max-[640px]:col-span-1' : ''}`}>
                    <span className="hd-policy-icon grid h-[38px] w-[38px] shrink-0 place-items-center rounded-[11px] bg-white text-navy shadow-sm"><Icon size={18} /></span>
                    <div><small className="mb-0.5 block text-[11px] font-bold uppercase tracking-[.08em] text-slate-500">{label}</small><p className="m-0 text-[13.5px] leading-[1.55] text-navy break-words">{text}</p></div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        <aside className="hd-aside sticky top-[92px] grid gap-4 self-start scroll-mt-[90px] max-[1100px]:static" ref={summaryRef} id="booking-summary">
          <div className="hd-summary overflow-hidden rounded-[16px] border border-[#e3e8ee] bg-white shadow-[0_6px_22px_rgba(16,42,67,.10)]">
            <div className="hd-summary-head flex items-center gap-2.5 px-5 py-[15px] text-[17px] font-bold text-white bg-navy"><CalendarDays size={20} /> Booking Summary</div>
            <div className="hd-summary-body">
              <div className="hd-summary-hotel">
                {images[0] && <img src={images[0]} alt="" onError={(event) => { event.currentTarget.hidden = true; }} />}
                <div>
                  <strong>{hotel.hotelName}</strong>
                  {hotel.averageRating > 0 && (
                    <span className="hd-summary-rating">
                      <Star size={13} fill="currentColor" /> {Number(hotel.averageRating).toFixed(1)}{hotel.totalReviews > 0 ? ` (${hotel.totalReviews} reviews)` : ''}
                    </span>
                  )}
                </div>
              </div>

              <dl className="hd-summary-rows mt-3 grid gap-2.5">
                <div><dt><CalendarDays size={15} /> Check-in</dt><dd className={stayForm.checkIn ? 'text-navy' : 'is-empty text-slate-500 italic'}>{stayForm.checkIn ? prettyDate(stayForm.checkIn) : 'Add date'}</dd></div>
                <div><dt><CalendarDays size={15} /> Check-out</dt><dd className={stayForm.checkOut ? 'text-navy' : 'is-empty text-slate-500 italic'}>{stayForm.checkOut ? prettyDate(stayForm.checkOut) : 'Add date'}</dd></div>
                <div><dt><Users size={15} /> Guests</dt><dd>{guestTotals.adults} Adult{guestTotals.adults === 1 ? '' : 's'}{guestTotals.children ? `, ${guestTotals.children} Child${guestTotals.children === 1 ? '' : 'ren'}` : ''}</dd></div>
                <div><dt><BedDouble size={15} /> Rooms</dt><dd>{stayForm.roomGuests.length} Room{stayForm.roomGuests.length === 1 ? '' : 's'}</dd></div>
              </dl>

              {!showStayForm && (
                <button type="button" className="hd-edit-btn" onClick={() => setEditStay(true)}><Pencil size={14} /> Change dates or guests</button>
              )}
              {showStayForm && (
                <form className="hd-stay-form" onSubmit={checkAvailability}>
                  <label>
                    Check in
                    <span className="hd-input">
                      <CalendarDays size={16} aria-hidden="true" />
                      <input ref={checkInRef} type="date" min={todayISO()} value={stayForm.checkIn} onClick={(event) => openDatePicker(event.currentTarget)} onChange={(event) => {
                        const checkIn = event.target.value;
                        setStayForm((current) => ({
                          ...current,
                          checkIn,
                          checkOut: current.checkOut && current.checkOut <= checkIn ? '' : current.checkOut,
                        }));
                        if (checkOutRef.current) checkOutRef.current.min = dayAfter(checkIn);
                        openDatePicker(checkOutRef.current);
                      }} />
                    </span>
                  </label>
                  <label>
                    Check out
                    <span className="hd-input">
                      <CalendarDays size={16} aria-hidden="true" />
                      <input ref={checkOutRef} type="date" min={stayForm.checkIn ? dayAfter(stayForm.checkIn) : addDays(1)} value={stayForm.checkOut} onClick={(event) => openDatePicker(event.currentTarget)} onChange={(event) => setStayForm((current) => ({ ...current, checkOut: event.target.value }))} />
                    </span>
                  </label>
                  <RoomGuestSelector
                    compact
                    roomGuests={stayForm.roomGuests}
                    onChange={(roomGuests) => setStayForm((current) => ({ ...current, roomGuests }))}
                  />
                  <button className="hd-outline-btn" type="submit"><Search size={16} /> Check availability</button>
                </form>
              )}

              <section className="hd-quote" aria-live="polite" aria-label="Live booking quote">
                {selectedRoom && <h3>{selectedRoom.roomName}</h3>}
                {!quotePayload && <p className="hd-hint">Choose your dates to see a live quote for this room.</p>}
                {quoteLoading && <p className="hd-hint" role="status">Checking current price and availability…</p>}
                {quoteError && !quoteLoading && <p className="hd-error" role="status">{quoteError}</p>}
                {displayedQuote && !quoteLoading && (
                  <dl>
                    <div><dt>Room Charges <small>({displayedQuote.rooms || displayedQuote.roomQuantity || 1} room × {displayedQuote.nights || 1} night{(displayedQuote.nights || 1) === 1 ? '' : 's'})</small></dt><dd>{inr(quoteRoomCharges)}</dd></div>
                    {displayedQuote.extraGuestCharges > 0 && <div><dt>Extra guest charges</dt><dd>{inr(displayedQuote.extraGuestCharges)}</dd></div>}
                    {displayedQuote.discount > 0 && <div className="hd-discount"><dt>Coupon discount{displayedQuote.coupon?.code ? ` (${displayedQuote.coupon.code})` : ''}</dt><dd>-{inr(displayedQuote.discount)}</dd></div>}
                    <div><dt>Taxes &amp; Fees</dt><dd>{inr(displayedQuote.taxes ?? 0)}</dd></div>
                    <div className="hd-total"><dt>Total Amount</dt><dd>{inr(displayedQuote.totalAmount)}</dd></div>
                  </dl>
                )}
              </section>

              <button type="button" className="hd-book-btn" onClick={continueToCheckout} disabled={!displayedQuote || quoteLoading}>
                <Lock size={17} /> Proceed to Book <ArrowRight size={17} />
              </button>
              {hotel.instantBooking && <span className="hd-instant"><Check size={14} /> Instant booking available</span>}
              <small className="hd-note">Price and availability are checked again at checkout.</small>
            </div>
            <div className="hd-secure">
              <ShieldCheck size={26} />
              <div><strong>100% Secure Booking</strong><span>Your details are safe with us</span></div>
            </div>
          </div>

          <div className="hd-card hd-good">
            <h3>Good to Know</h3>
            <ul>
              {hotel.checkInTime && <li><Check size={15} /> Check-in: {hotel.checkInTime}</li>}
              {hotel.checkOutTime && <li><Check size={15} /> Check-out: {hotel.checkOutTime}</li>}
              {hotel.cancellationPolicy?.type === 'free' && <li><Check size={15} /> {hotelFreeHours ? `Free Cancellation up to ${hotelFreeHours} hrs before check-in` : 'Free Cancellation available'}</li>}
              {!hotel.checkInTime && !hotel.checkOutTime && hotel.cancellationPolicy?.type !== 'free' && <li className="hd-muted"><Clock3 size={15} /> Stay timings will be confirmed at booking.</li>}
            </ul>
          </div>

          {hotel.managedBy?.businessName && <div className="managed-card"><small>Hosted by</small><h3>{hotel.managedBy.businessName}</h3>{hotel.managedBy.about && <p>{hotel.managedBy.about}</p>}</div>}
        </aside>
      </div>

      <div className="hd-location mt-[34px] scroll-mt-[140px]" id="location">
        <NearbyPlaces latitude={hotel.latitude} longitude={hotel.longitude} hotelName={hotel.hotelName} />
      </div>

      {reviews.length > 0 && (
        <section className="hd-reviews mt-[34px] scroll-mt-[140px]" id="reviews" aria-labelledby="hd-reviews-title">
          <header className="hd-reviews-head mb-4 flex flex-wrap items-end justify-between gap-[14px]">
            <div>
              <span className="hd-eyebrow mb-0.5 block text-[11px] font-bold uppercase tracking-[.12em] text-[#e8821a]">Words from guests</span>
              <h2 className="m-0 text-[23px] leading-[1.2] text-navy max-[640px]:text-[20px]" id="hd-reviews-title">Guest reviews</h2>
            </div>
            {hotel.averageRating > 0 && (
              <div className="hd-reviews-score flex items-center gap-3 rounded-[16px] border border-[#e3e8ee] bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)]">
                <b className="text-[30px] leading-none text-navy">{Number(hotel.averageRating).toFixed(1)}</b>
                <div>
                  <StarRating count={hotel.averageRating} size={13} />
                  {hotel.totalReviews > 0 && <small>{hotel.totalReviews} review{hotel.totalReviews === 1 ? '' : 's'}</small>}
                </div>
              </div>
            )}
          </header>
          <div className="hd-review-grid grid grid-cols-3 gap-4 max-[1100px]:grid-cols-2 max-[640px]:grid-cols-1">
            {reviews.map((review) => (
              <article className="hd-review flex flex-col gap-2 rounded-[18px] border border-[#e3e8ee] bg-white p-[18px] shadow-[0_1px_2px_rgba(16,42,67,.04),0_8px_24px_rgba(16,42,67,.06)]" key={review.id}>
                <div className="hd-review-top flex items-center gap-3">
                  <span className="hd-avatar grid h-10 w-10 shrink-0 place-items-center rounded-full bg-navy font-bold text-white" aria-hidden="true">{initialOf(review.author?.name)}</span>
                  <div>
                    <strong className="block text-[14px] text-navy">{review.author?.name || 'Guest'}</strong>
                    <small className="mt-px block text-[12px] text-slate-500">
                      {review.verifiedStay && <span className="hd-verified inline-flex items-center gap-[3px] font-semibold text-[#167a42]"><BadgeCheck size={13} /> Verified stay</span>}
                      {review.verifiedStay && reviewDate(review.createdAt) && ' · '}
                      {reviewDate(review.createdAt)}
                    </small>
                  </div>
                </div>
                <StarRating count={review.rating} size={13} />
                {review.title && <h3 className="mt-1 mb-0 text-[15px] font-bold text-navy">{review.title}</h3>}
                {review.comment && <p className="m-0 text-[13.5px] leading-[1.65] text-body">{review.comment}</p>}
              </article>
            ))}
          </div>
        </section>
      )}
      <div className="hd-mobilebar hidden max-[1100px]:fixed max-[1100px]:inset-x-0 max-[1100px]:bottom-0 max-[1100px]:z-40 max-[1100px]:flex max-[1100px]:items-center max-[1100px]:justify-between max-[1100px]:gap-[14px] max-[1100px]:border-t max-[1100px]:border-[#e3e8ee] max-[1100px]:bg-white max-[1100px]:px-4 max-[1100px]:py-[10px] max-[1100px]:shadow-[0_-6px_20px_rgba(16,42,67,.12)]" aria-label="Booking shortcut">
        <div><small className="block max-w-[52vw] truncate text-[12px] text-slate-500">{selectedRoom?.roomName || 'Choose a room'}</small><strong className="text-[19px] text-navy">{displayedQuote ? inr(displayedQuote.totalAmount) : 'See live price'}</strong></div>
        <button className="h-11 rounded-full bg-[#f5b731] px-[22px] text-[14px] font-bold text-navy" type="button" onClick={displayedQuote ? continueToCheckout : focusBookingForm}>
          {displayedQuote ? 'Proceed to Book' : 'Choose dates'}
        </button>
      </div>
    </article>
    </>
  );
}