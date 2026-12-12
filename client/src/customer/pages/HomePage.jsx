import {
  ArrowLeft, ArrowRight, Award, BadgePercent, Check, ChevronLeft, ChevronRight,
  Copy, CreditCard, Headphones, Mail, ShieldCheck, Tag,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { publicApi } from '../../services/publicService.js';
import { extractError, inr } from '../../utils/format.js';
import { customerImageUrl } from '../utils/media.js';
import { DEFAULT_HERO_INTERVAL, getHeroSlides } from '../utils/heroImages.js';
import { getHomepageSectionLayout, mergeHomepageHotels } from '../utils/homepageSections.js';
import HotelCard from '../../components/ui/HotelCard.jsx';
import HotelSearchForm from '../../components/ui/HotelSearchForm.jsx';
import ErrorState from '../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../components/ui/LoadingState.jsx';
import { partitionOffers } from '../utils/offers.js';

const TRUST_STRIP_ITEMS = [
  { icon: Award, title: 'Best Price Guarantee', text: 'Get the best deals' },
  { icon: BadgePercent, title: 'Free Cancellation (up to 24 hrs)', text: 'Plan with confidence' },
  { icon: ShieldCheck, title: 'Verified Hotels', text: 'Service Ready Hotels' },
  { icon: Headphones, title: '24x7 Support', text: 'Always here to help' },
  { icon: CreditCard, title: 'Secure Payment', text: '100% Safe & Secure' },
];

const HERO_BADGES = [
  { icon: ShieldCheck, label: 'Trusted Platform' },
  { icon: Headphones, label: '24x7 Support' },
  { icon: Tag, label: 'Best Prices' },
];

const DESTINATION_SCENES = {
  delhi: { name: 'delhi', initials: 'DL' },
  goa: { name: 'goa', initials: 'GO' },
  mumbai: { name: 'mumbai', initials: 'MU' },
  jaipur: { name: 'jaipur', initials: 'JP' },
  manali: { name: 'manali', initials: 'MA' },
  shimla: { name: 'shimla', initials: 'SH' },
  agra: { name: 'agra', initials: 'AG' },
  bengaluru: { name: 'bengaluru', initials: 'BE' },
  bangalore: { name: 'bengaluru', initials: 'BE' },
};
const EMPTY_DESTINATIONS = [];

function getDestinationScene(name, key) {
  const city = `${name || ''} ${key || ''}`.toLowerCase().replace(/[^a-z]/g, '');
  const match = Object.entries(DESTINATION_SCENES).find(([alias]) => city.includes(alias));
  return match?.[1] || { name: 'india', initials: 'IN' };
}

function DestinationArtwork({ image, name, keyName }) {
  const [imageFailed, setImageFailed] = useState(false);
  const scene = getDestinationScene(name, keyName);

  useEffect(() => {
    setImageFailed(false);
  }, [image]);

  if (!image || imageFailed) {
    return (
      <span className="destination-fallback-scene" data-destination={scene.name} aria-hidden="true">
        <span className="destination-scene-sun" />
        <span className="destination-scene-horizon" />
        <span className="destination-scene-monogram">{scene.initials}</span>
      </span>
    );
  }

  return (
    <img
      src={image}
      alt=""
      loading="lazy"
      draggable="false"
      onError={() => setImageFailed(true)}
    />
  );
}

function renderHeroHeading(rawTitle) {
  const text = String(rawTitle || '').trim();
  if (!text) {
    return (
      <>
        Stay Smart. Stay Comfortable.
        <span className="hero-title-accent">Only at HotelUpWala</span>
      </>
    );
  }
  if (text.includes('\n')) {
    const [first, ...rest] = text.split('\n').filter(Boolean);
    return (
      <>
        {first}
        {rest.length > 0 && <span className="hero-title-accent">{rest.join(' ')}</span>}
      </>
    );
  }
  const marker = 'Only at HotelUpWala';
  const idx = text.toLowerCase().indexOf(marker.toLowerCase());
  if (idx > 0) {
    return (
      <>
        {text.slice(0, idx).trim()}
        <span className="hero-title-accent">{text.slice(idx).trim()}</span>
      </>
    );
  }
  return text;
}

function offerBadge(offer) {
  const value = Number(offer?.value);
  if (!Number.isFinite(value) || value <= 0) return 'Special Offer';
  return offer.discountType === 'flat' ? `${inr(value)} OFF` : `${value}% OFF`;
}

function offerTerms(offer) {
  const terms = [];
  if (offer.discountType === 'percentage' && Number(offer.maxDiscount) > 0) terms.push(`Up to ${inr(offer.maxDiscount)}`);
  if (Number(offer.minBookingAmount) > 0) terms.push(`Min. booking ${inr(offer.minBookingAmount)}`);
  if (offer.firstBookingOnly) terms.push('First booking only');
  if (offer.weekendOnly) terms.push('Weekend stays');
  if (offer.validTill) {
    const date = new Date(offer.validTill);
    if (!Number.isNaN(date.getTime())) {
      terms.push(`Valid till ${date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`);
    }
  }
  return terms;
}

function SafeAction({ href, children, className }) {
  const destination = typeof href === 'string' && href.trim() ? href.trim() : '/hotels';
  if (/^https?:\/\//i.test(destination)) {
    return <a className={className} href={destination} target="_blank" rel="noreferrer">{children}</a>;
  }
  if (destination.startsWith('/') && !destination.startsWith('//')) {
    return <Link className={className} to={destination}>{children}</Link>;
  }
  return null;
}

export default function HomePage() {
  const [home, setHome] = useState(null);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const [newsletterFeedback, setNewsletterFeedback] = useState({ type: '', text: '' });
  const [heroIndex, setHeroIndex] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [destinationScroll, setDestinationScroll] = useState({ canScrollPrev: false, canScrollNext: false });
  const [isDraggingDestinations, setIsDraggingDestinations] = useState(false);
  const destTrackRef = useRef(null);
  const destinationDragRef = useRef({ active: false, startX: 0, startScrollLeft: 0, moved: false });

  const loadHome = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const homeData = await publicApi.home();
      setHome(homeData);
      const now = Date.now();
      const nonExpiredOffers = (homeData?.offers || []).filter((offer) => {
        if (offer?.validTill) {
          const till = new Date(offer.validTill).getTime();
          if (Number.isFinite(till) && till < now) return false;
        }
        return true;
      });
      const { visible } = partitionOffers(nonExpiredOffers);
      setOffers(visible);
    } catch (err) {
      setError(extractError(err, 'We could not load our stays right now.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadHome(); }, [loadHome]);

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = (event) => setReducedMotion(event.matches);
    setReducedMotion(preference.matches);
    if (preference.addEventListener) preference.addEventListener('change', updatePreference);
    else preference.addListener?.(updatePreference);
    return () => {
      if (preference.removeEventListener) preference.removeEventListener('change', updatePreference);
      else preference.removeListener?.(updatePreference);
    };
  }, []);

  const featuredHotels = home?.featuredHotels || [];
  const popularHotels = home?.popularHotels || [];
  const displayedHotels = mergeHomepageHotels(featuredHotels, popularHotels);
  const destinations = home?.destinations || EMPTY_DESTINATIONS;
  const locations = home?.locations;
  const offerBanners = (home?.banners || []).filter((banner) => ['offer', 'promo'].includes(banner.placement));
  const heroSlides = useMemo(() => getHeroSlides(home), [home]);
  const heroSlide = heroSlides[heroIndex % heroSlides.length];
  const sectionLayout = useMemo(() => getHomepageSectionLayout(home?.sections), [home?.sections]);
  const configuredInterval = Number(home?.heroIntervalMs);
  const heroInterval = Number.isFinite(configuredInterval)
    ? Math.max(2500, Math.min(15000, configuredInterval))
    : DEFAULT_HERO_INTERVAL;

  const updateDestinationScroll = useCallback(() => {
    const track = destTrackRef.current;
    if (!track) return;
    const maxScroll = track.scrollWidth - track.clientWidth;
    const nextScrollState = {
      canScrollPrev: track.scrollLeft > 2,
      canScrollNext: maxScroll - track.scrollLeft > 2,
    };
    setDestinationScroll((current) => {
      if (
        current.canScrollPrev === nextScrollState.canScrollPrev
        && current.canScrollNext === nextScrollState.canScrollNext
      ) return current;
      return nextScrollState;
    });
  }, []);

  useEffect(() => {
    const track = destTrackRef.current;
    if (!track) return undefined;
    updateDestinationScroll();
    track.addEventListener('scroll', updateDestinationScroll, { passive: true });
    window.addEventListener('resize', updateDestinationScroll);
    return () => {
      track.removeEventListener('scroll', updateDestinationScroll);
      window.removeEventListener('resize', updateDestinationScroll);
    };
  }, [destinations, updateDestinationScroll]);

  useEffect(() => {
    if (heroSlides.length < 2 || reducedMotion) return undefined;
    const timer = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % heroSlides.length);
    }, heroInterval);
    return () => window.clearInterval(timer);
  }, [heroSlides.length, heroInterval, reducedMotion]);

  useEffect(() => {
    setHeroIndex(0);
  }, [heroSlides.length]);

  const subscribe = async (event) => {
    event.preventDefault();
    const cleaned = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      const msg = 'Please enter a valid email address.';
      setNewsletterFeedback({ type: 'error', text: msg });
      toast.error(msg);
      return;
    }
    setSubscribing(true);
    setNewsletterFeedback({ type: '', text: '' });
    try {
      const result = await publicApi.newsletter(cleaned);
      if (result?.alreadySubscribed) {
        const msg = 'You are already subscribed with this email address.';
        setNewsletterFeedback({ type: 'info', text: msg });
        toast.success(msg);
      } else {
        const msg = 'Subscribed! Exclusive hotel deals will be sent to your inbox.';
        setNewsletterFeedback({ type: 'success', text: msg });
        toast.success(msg);
        setEmail('');
      }
    } catch (err) {
      const msg = extractError(err, 'We could not subscribe you right now.');
      setNewsletterFeedback({ type: 'error', text: msg });
      toast.error(msg);
    } finally {
      setSubscribing(false);
    }
  };

  const copyCode = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      toast.success(`Code ${code} copied`);
      window.setTimeout(() => setCopiedCode((current) => (current === code ? '' : current)), 2000);
    } catch {
      toast.error(`Could not copy. Your code is ${code}`);
    }
  };

  const scrollDestinations = (direction) => {
    if (!destTrackRef.current) return;
    destTrackRef.current.scrollBy({
      left: direction * destTrackRef.current.clientWidth * 0.8,
      behavior: reducedMotion ? 'auto' : 'smooth',
    });
  };

  const handleDestinationPointerDown = (event) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    destinationDragRef.current = {
      active: true,
      startX: event.clientX,
      startScrollLeft: event.currentTarget.scrollLeft,
      moved: false,
    };
    setIsDraggingDestinations(true);
  };

  const handleDestinationPointerMove = (event) => {
    const drag = destinationDragRef.current;
    if (!drag.active) return;
    const delta = event.clientX - drag.startX;
    if (Math.abs(delta) > 5) {
      if (!drag.moved) event.currentTarget.setPointerCapture(event.pointerId);
      drag.moved = true;
      event.preventDefault();
    }
    event.currentTarget.scrollLeft = drag.startScrollLeft - delta;
  };

  const handleDestinationPointerUp = () => {
    if (destinationDragRef.current.moved) {
      window.setTimeout(() => {
        destinationDragRef.current.moved = false;
      }, 0);
    }
    destinationDragRef.current.active = false;
    setIsDraggingDestinations(false);
  };

  const handleDestinationClickCapture = (event) => {
    if (!destinationDragRef.current.moved) return;
    event.preventDefault();
    event.stopPropagation();
    destinationDragRef.current.moved = false;
  };

  if (loading) return <PageLoader message="Finding your next favourite stay..." />;
  if (error) return <section className="wrap page-section"><ErrorState message={error} onRetry={loadHome} /></section>;

  const sectionContent = {
    hero: (
      <section
        className="home-hero huw-hero"
        aria-label="Featured hotel and destination photography"
      >
        <div className="hero-fade-layers" aria-hidden="true">
          {heroSlides.map((slide, index) => (
            <span
              key={slide.id || slide.image}
              className={`hero-fade-layer ${index === heroIndex ? 'active' : ''}`}
              style={{ '--hero-fade-image': `url("${slide.image}")` }}
            />
          ))}
        </div>
        <div className="wrap home-hero-content">
          <div className="hero-top-grid">
            <div className="hero-copy-block">
              <h1>{renderHeroHeading(heroSlide?.title)}</h1>
              <p>{heroSlide?.subtitle || 'Discover the best hotels across India with premium service and great prices.'}</p>

              <div className="hero-mini-badges" aria-label="Platform highlights">
                {HERO_BADGES.map(({ icon: Icon, label }) => (
                  <div className="hero-mini-badge" key={label}>
                    <span className="hero-mini-badge-icon"><Icon size={16} /></span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>

              {heroSlide?.buttonText && (
                <div className="hero-cta-wrap">
                  <SafeAction className="hero-managed-action" href={heroSlide.linkUrl}>
                    {heroSlide.buttonText} <ArrowRight size={16} />
                  </SafeAction>
                </div>
              )}
            </div>

            <div className="hero-seal-wrap" aria-hidden="true">
              <div className="hero-seal-badge">
                <span className="hero-seal-stars">★ ★ ★</span>
                <strong>Service Ready Hotels</strong>
                <small>Verified Across India</small>
              </div>
            </div>
          </div>

          <HotelSearchForm destinations={destinations} locations={locations} />
        </div>

        {heroSlides.length > 1 && (
          <div className="hero-slider-controls" role="group" aria-label="Hero image navigation">
            <button
              type="button"
              className="hero-slider-arrow"
              aria-label="Previous hero image"
              onClick={() => setHeroIndex((index) => (index - 1 + heroSlides.length) % heroSlides.length)}
            >
              <ArrowLeft size={17} />
            </button>
            {heroSlides.map((slide, index) => (
              <button
                type="button"
                key={slide.id || slide.image}
                className={index === heroIndex ? 'active' : ''}
                aria-label={`Show hero image ${index + 1}`}
                aria-current={index === heroIndex ? 'true' : undefined}
                onClick={() => setHeroIndex(index)}
              />
            ))}
            <button
              type="button"
              className="hero-slider-arrow"
              aria-label="Next hero image"
              onClick={() => setHeroIndex((index) => (index + 1) % heroSlides.length)}
            >
              <ArrowRight size={17} />
            </button>
          </div>
        )}
      </section>
    ),

    destinations: destinations.length > 0 && (
      <section className="page-section huw-section wrap" aria-labelledby="destinations-heading">
        <div className="section-heading section-heading-centered">
          <div>
            <h2 id="destinations-heading">Popular Destinations</h2>
            <p className="section-subtitle">Explore top cities for your next stay</p>
          </div>
        </div>

        <div className="destination-carousel-wrap">
          <div className="destination-carousel-controls">
            <button
              type="button"
              className="carousel-nav-btn"
              aria-label="Scroll destinations left"
              aria-controls="popular-destinations-track"
              disabled={!destinationScroll.canScrollPrev}
              onClick={() => scrollDestinations(-1)}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="carousel-nav-btn"
              aria-label="Scroll destinations right"
              aria-controls="popular-destinations-track"
              disabled={!destinationScroll.canScrollNext}
              onClick={() => scrollDestinations(1)}
            >
              <ChevronRight size={18} />
            </button>
          </div>
          <div
            id="popular-destinations-track"
            role="region"
            aria-label="Popular destinations"
            className={`destination-grid huw-destination-row${isDraggingDestinations ? ' is-dragging' : ''}`}
            ref={destTrackRef}
            onPointerDown={handleDestinationPointerDown}
            onPointerMove={handleDestinationPointerMove}
            onPointerUp={handleDestinationPointerUp}
            onPointerCancel={handleDestinationPointerUp}
            onClickCapture={handleDestinationClickCapture}
            onDragStart={(event) => event.preventDefault()}
          >
            {destinations.map((destination) => {
              const image = customerImageUrl(destination.image);
              const hotelCount = Number(destination.hotels);
              const hasHotelCount = destination.hotels !== undefined
                && destination.hotels !== null
                && String(destination.hotels).trim() !== ''
                && Number.isFinite(hotelCount);
              return (
                <Link
                  className="destination-card"
                  key={destination.id || destination.name}
                  to={`/hotels?city=${encodeURIComponent(destination.key || destination.name)}`}
                >
                  <DestinationArtwork image={image} name={destination.name} keyName={destination.key} />
                  <span className="destination-overlay" />
                  <span className="destination-name">
                    {destination.name}
                    {hasHotelCount && <small>{hotelCount} {hotelCount === 1 ? 'Hotel' : 'Hotels'}</small>}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
    ),

    featuredHotels: displayedHotels.length > 0 && (
      <section className="page-section huw-section wrap" aria-labelledby="popular-hotels-heading">
        <div className="section-heading popular-hotels-heading">
          <div className="section-heading-spacer" aria-hidden="true" />
          <div className="section-heading-center-copy">
            <h2 id="popular-hotels-heading">Our Popular Hotels</h2>
            <p className="section-subtitle">Stay at the best locations with great service</p>
          </div>
          <Link className="view-all-pill-btn" to="/hotels">
            View All Cities <ArrowRight size={15} />
          </Link>
        </div>
        <div className={`hotel-grid huw-popular-grid ${displayedHotels.length === 1 ? 'single-hotel' : ''}`}>
          {displayedHotels.slice(0, 8).map((hotel) => (
            <HotelCard key={hotel.id || hotel.slug} hotel={hotel} />
          ))}
        </div>
      </section>
    ),

    trust: (
      <section className="wrap huw-trust-wrap" aria-label="Why book with HotelUpWala">
        <div className="huw-trust-strip">
          {TRUST_STRIP_ITEMS.map(({ icon: Icon, title, text }) => (
            <div className="huw-trust-item" key={title}>
              <span className="huw-trust-icon"><Icon size={24} strokeWidth={1.8} /></span>
              <div>
                <strong>{title}</strong>
                <small>{text}</small>
              </div>
            </div>
          ))}
        </div>
      </section>
    ),

    offers: (offers.length > 0 || offerBanners.length > 0) ? (
      <section className="page-section huw-section wrap" aria-labelledby="offers-heading">
        <div className="section-heading popular-hotels-heading">
          <div className="section-heading-spacer" aria-hidden="true" />
          <div className="section-heading-center-copy">
            <h2 id="offers-heading">Exclusive Deals &amp; Offers</h2>
            <p className="section-subtitle">Save more on your next booking with verified offers</p>
          </div>
          <Link className="view-all-pill-btn" to="/offers">
            View Offers <ArrowRight size={15} />
          </Link>
        </div>

        {offerBanners.length > 0 && (
          <div className="home-promotion-grid">
            {offerBanners.map((banner) => {
              const image = customerImageUrl(banner.image);
              return (
                <article className="home-promotion-card" key={banner.id || banner.title}>
                  {image && <img src={image} alt={banner.title} loading="lazy" />}
                  <div>
                    <span className="eyebrow">{banner.placement === 'offer' ? 'Offer' : 'Promotion'}</span>
                    <h3>{banner.title}</h3>
                    {banner.subtitle && <p>{banner.subtitle}</p>}
                    <SafeAction className="subtle-link" href={banner.linkUrl || '/offers'}>
                      {banner.buttonText || 'View Offers'} <ArrowRight size={15} />
                    </SafeAction>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {offers.length > 0 && (
          <div className="home-offers-grid">
            {offers.slice(0, 3).map((offer) => {
              const terms = offerTerms(offer);
              const code = offer.code;
              return (
                <article className="huw-offer-card" key={code || offer.id}>
                  <div className="huw-offer-badge-row">
                    <span className="huw-offer-badge">{offerBadge(offer)}</span>
                    {offer.weekendOnly && <span className="huw-offer-tag">Weekend Special</span>}
                  </div>
                  <h3>{offer.title || code}</h3>
                  {offer.description && <p>{offer.description}</p>}
                  {terms.length > 0 && (
                    <ul className="huw-offer-terms">
                      {terms.map((term) => <li key={term}>{term}</li>)}
                    </ul>
                  )}
                  <div className="huw-offer-actions">
                    {code && (
                      <button
                        type="button"
                        className={`offer-code ${copiedCode === code ? 'copied' : ''}`}
                        onClick={() => copyCode(code)}
                        aria-label={`Copy code ${code}`}
                      >
                        <span>{code}</span>
                        {copiedCode === code ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy</>}
                      </button>
                    )}
                    <Link className="huw-offer-view-btn" to="/offers">
                      View Offers <ArrowRight size={14} />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    ) : null,

    about: home?.about && (
      <section className="page-section huw-section section-wash" aria-labelledby="about-home-heading">
        <div className="wrap home-about-preview huw-about-card">
          <div className="huw-about-copy">
            <span className="eyebrow">About HotelUpWala</span>
            <h2 id="about-home-heading">{home.about.title}</h2>
            <p>{home.about.content}</p>
            <div className="huw-about-actions">
              <Link className="huw-btn navy sm" to="/about">
                Learn More About Us <ArrowRight size={15} />
              </Link>
              <Link className="subtle-link" to="/hotels">
                Explore Hotels <ArrowRight size={15} />
              </Link>
            </div>
          </div>
          {customerImageUrl(home.about.image) && (
            <div className="huw-about-media">
              <img src={customerImageUrl(home.about.image)} alt={home.about.title || 'About HotelUpWala'} loading="lazy" />
            </div>
          )}
        </div>
      </section>
    ),

    newsletter: (
      <section className="wrap huw-newsletter-wrap" aria-labelledby="newsletter-heading">
        <div className="newsletter-section huw-newsletter">
          <div className="huw-newsletter-copy">
            <span className="huw-newsletter-icon" aria-hidden="true"><Mail size={22} /></span>
            <div>
              <h2 id="newsletter-heading">Subscribe for Exclusive Offers</h2>
              <p>Get the latest deals, discounts and hotel offers directly in your inbox.</p>
            </div>
          </div>
          <div className="huw-newsletter-form-wrap">
            <form onSubmit={subscribe} noValidate>
              <label className="sr-only" htmlFor="newsletter-email">Your email address</label>
              <input
                id="newsletter-email"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (newsletterFeedback.text) setNewsletterFeedback({ type: '', text: '' });
                }}
                placeholder="Enter your email address"
              />
              <button className="huw-btn newsletter-gold-btn" type="submit" disabled={subscribing}>
                {subscribing ? 'Subscribing…' : 'Subscribe'}
              </button>
            </form>
            {newsletterFeedback.text && (
              <p className={`newsletter-feedback ${newsletterFeedback.type}`} role="status">
                {newsletterFeedback.text}
              </p>
            )}
          </div>
        </div>
      </section>
    ),
  };

  return (
    <>
      {sectionLayout.filter((section) => section.visible).map((section) => (
        <Fragment key={section.key}>{sectionContent[section.key]}</Fragment>
      ))}
    </>
  );
}
