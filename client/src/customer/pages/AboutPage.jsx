import { ArrowRight, Compass, Eye, Handshake, Search, ShieldCheck, Sparkles, Target, Wallet, Zap } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { publicApi } from '../../services/publicService.js';
import { customerImageUrl } from '../utils/media.js';
import { ABOUT_EDITORIAL_PHOTO } from '../utils/heroImages.js';
import { PageLoader } from '../../components/ui/LoadingState.jsx';
import '../../styles/customer/about-contact.css';

const FEATURE_ICONS = { discovery: Search, partners: Handshake, booking: ShieldCheck, destinations: Compass };

const DEFAULT_FEATURES = [
  { key: 'discovery', title: 'Easy Hotel Discovery', body: 'Search destinations, dates and property types in one focused flow.' },
  { key: 'partners', title: 'Trusted Hotel Partners', body: 'Explore stays managed through the HotelUpWala hotel partner network.' },
  { key: 'booking', title: 'Simple Booking Experience', body: 'Move from hotel details and room selection through checkout with clear steps.' },
  { key: 'destinations', title: 'Destinations Across India', body: 'Discover stays in cities and destinations published through live platform data.' },
];

const TRUST = [
  { Icon: Zap, text: 'Live availability' },
  { Icon: Wallet, text: 'Clear pricing' },
  { Icon: ShieldCheck, text: 'Secure checkout' },
];

export default function AboutPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    publicApi.home()
      .then((home) => { if (active) setData(home?.about || null); })
      .catch(() => { if (active) setData(null); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  if (loading) return <PageLoader message="Gathering the details..." />;

  const sections = (data?.sections || []).filter((section) => section.visible !== false);
  const byKey = (key) => sections.find((section) => section.key === key);
  const story = byKey('story');
  const mission = byKey('mission');
  const vision = byKey('vision');
  const why = byKey('why');
  const configuredFeatures = (data?.sections || []).some((section) => section.key?.startsWith('feature-'));
  const features = configuredFeatures ? sections.filter((section) => section.key?.startsWith('feature-')) : DEFAULT_FEATURES;
  const heroImage = customerImageUrl(data?.image) || ABOUT_EDITORIAL_PHOTO.src;

  return (
    <article className="ab-page">
      <section className="ab-hero">
        <div className="wrap ab-hero-grid">
          <div className="ab-hero-copy">
            <span className="ab-eyebrow"><Sparkles size={14} /> About HotelUpWala</span>
            <h1>{data?.title || 'Thoughtful stays, brought closer.'}</h1>
            <p>{data?.content || 'We help travellers across India discover hotels, compare their choices and complete their bookings with clarity.'}</p>
            <div className="ab-hero-actions">
              <Link className="ab-btn gold" to="/hotels">Explore hotels <ArrowRight size={16} /></Link>
              <Link className="ab-btn ghost" to="/contact">Contact us</Link>
            </div>
            <ul className="ab-trust">
              {TRUST.map(({ Icon, text }) => <li key={text}><Icon size={16} /> {text}</li>)}
            </ul>
          </div>
          <figure className="ab-hero-media">
            <div className="ab-frame">
              <img src={heroImage} alt={data?.image ? 'HotelUpWala story' : ABOUT_EDITORIAL_PHOTO.title} />
            </div>
            {!data?.image && (
              <figcaption className="ab-credit">
                Photo: <a href={ABOUT_EDITORIAL_PHOTO.source} target="_blank" rel="noreferrer">{ABOUT_EDITORIAL_PHOTO.artist}</a>
                {' · '}<a href={ABOUT_EDITORIAL_PHOTO.licenseUrl} target="_blank" rel="noreferrer">{ABOUT_EDITORIAL_PHOTO.license}</a>
              </figcaption>
            )}
          </figure>
        </div>
      </section>

      <section className="wrap ab-story">
        <div>
          <span className="ab-eyebrow dark">Our story</span>
          <h2>{story?.title || 'Making hotel discovery feel simpler'}</h2>
        </div>
        <p>{story?.body || 'HotelUpWala brings hotel details, availability and booking tools into one customer experience. The platform is designed to help people explore destinations and choose stays that suit their trip, with information sourced from hotel partners and the platform’s live inventory.'}</p>
      </section>

      <section className="wrap ab-values">
        <article className="ab-value ab-value-dark">
          <span className="ab-value-icon"><Target size={22} /></span>
          <span className="ab-label">Our mission</span>
          <h3>{mission?.title || 'Make every stay easier to find'}</h3>
          <p>{mission?.body || 'Present useful hotel information and straightforward booking steps so travellers can make informed decisions.'}</p>
        </article>
        <article className="ab-value">
          <span className="ab-value-icon"><Eye size={22} /></span>
          <span className="ab-label">Our vision</span>
          <h3>{vision?.title || 'Be a trusted travel stay companion'}</h3>
          <p>{vision?.body || 'Build a clear, responsive platform that connects travellers with hotel partners across India.'}</p>
        </article>
      </section>

      <section className="wrap ab-why">
        <div className="ab-why-head">
          <span className="ab-eyebrow dark">Why choose us</span>
          <h2>{why?.title || 'Built around the booking journey'}</h2>
          {why?.body && <p>{why.body}</p>}
        </div>
        <div className="ab-feature-grid">
          {features.map((feature, index) => {
            const key = feature.key.replace(/^feature-/, '');
            const Icon = FEATURE_ICONS[feature.icon || key] || Sparkles;
            return (
              <article className="ab-feature" key={feature.key}>
                <span className="ab-feature-no">{String(index + 1).padStart(2, '0')}</span>
                <span className="ab-feature-icon"><Icon size={22} /></span>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="wrap ab-cta-wrap">
        <div className="ab-cta">
          <div>
            <h2>Ready to find your next stay?</h2>
            <p>Browse hotels across India, compare rooms and book with confidence.</p>
          </div>
          <div className="ab-cta-actions">
            <Link className="ab-btn gold" to="/hotels">Explore hotels <ArrowRight size={16} /></Link>
            <Link className="ab-btn outline" to="/offers">See offers</Link>
          </div>
        </div>
      </section>
    </article>
  );
}