import {
  ArrowRight, BadgePercent, CalendarDays, Check, Clock3, Copy, Search, ShieldCheck, Sparkles, Ticket, UserRound, Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { publicApi } from '../../services/publicService.js';
import { extractError, inr } from '../../utils/format.js';
import { partitionOffers } from '../utils/offers.js';
import ErrorState from '../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../components/ui/LoadingState.jsx';
import '../../styles/customer/offers.css';

const FILTERS = [
  { id: 'all', label: 'All offers', test: () => true },
  { id: 'percentage', label: 'Percentage off', test: (offer) => offer.discountType === 'percentage' },
  { id: 'flat', label: 'Flat savings', test: (offer) => offer.discountType === 'flat' },
  { id: 'weekend', label: 'Weekend stays', test: (offer) => Boolean(offer.weekendOnly) },
  { id: 'first', label: 'First booking', test: (offer) => Boolean(offer.firstBookingOnly) },
];

const STEPS = [
  { Icon: Search, title: 'Pick your stay', text: 'Search destinations and choose a hotel and room you love.' },
  { Icon: Ticket, title: 'Add the code', text: 'Enter your offer code on the checkout page before you pay.' },
  { Icon: Sparkles, title: 'Enjoy the saving', text: 'Your discount is calculated and shown before payment.' },
];

function valueLabel(offer) {
  const value = Number(offer.value);
  if (!Number.isFinite(value)) return '';
  return offer.discountType === 'percentage' ? `${value}%` : inr(value);
}

function expiryInfo(validTill) {
  if (!validTill) return null;
  const end = new Date(validTill);
  if (Number.isNaN(end.getTime())) return null;
  const days = Math.ceil((end.getTime() - Date.now()) / 86400000);
  const date = end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  if (days <= 0) return { urgent: true, text: 'Ends today', date };
  if (days === 1) return { urgent: true, text: 'Ends tomorrow', date };
  if (days <= 7) return { urgent: true, text: `Ends in ${days} days`, date };
  return { urgent: false, text: `Valid till ${date}`, date };
}

function conditionsFor(offer) {
  return [
    offer.minBookingAmount > 0 && { Icon: Wallet, text: `Min. booking ${inr(offer.minBookingAmount)}` },
    offer.discountType === 'percentage' && offer.maxDiscount > 0 && { Icon: BadgePercent, text: `Save up to ${inr(offer.maxDiscount)}` },
    offer.weekendOnly && { Icon: CalendarDays, text: 'Weekend stays' },
    offer.firstBookingOnly && { Icon: UserRound, text: 'First booking only' },
  ].filter(Boolean);
}

function CodeBox({ code, copied, onCopy }) {
  return (
    <div className="of-code">
      <div>
        <span>Offer code</span>
        <b>{code}</b>
      </div>
      <button type="button" className={copied ? 'copied' : ''} onClick={() => onCopy(code)} aria-label={`Copy offer code ${code}`}>
        {copied ? <><Check size={15} /> Copied</> : <><Copy size={15} /> Copy</>}
      </button>
    </div>
  );
}

function OfferTicket({ offer, featured = false, copiedCode, onCopy }) {
  const expiry = expiryInfo(offer.validTill);
  const conditions = conditionsFor(offer);
  const label = valueLabel(offer);
  return (
    <article className={`of-ticket ${featured ? 'of-ticket-featured' : ''}`}>
      <div className="of-stub">
        <span className="of-stub-tag">{offer.weekendOnly ? 'Weekend offer' : offer.firstBookingOnly ? 'First booking' : featured ? 'Featured offer' : 'Special offer'}</span>
        {label && (
          <div className="of-value">
            <strong>{label}</strong>
            <span>OFF</span>
          </div>
        )}
        {offer.discountType === 'percentage' && offer.maxDiscount > 0 && <small>up to {inr(offer.maxDiscount)}</small>}
      </div>
      <div className="of-perforation" aria-hidden="true"><i /><i /></div>
      <div className="of-body">
        <h2>{offer.title}</h2>
        {offer.description && <p>{offer.description}</p>}
        {conditions.length > 0 && (
          <ul className="of-conditions">
            {conditions.map(({ Icon, text }) => <li key={text}><Icon size={14} /> {text}</li>)}
          </ul>
        )}
        <CodeBox code={offer.code} copied={copiedCode === offer.code} onCopy={onCopy} />
        <div className="of-foot">
          {expiry && <span className={`of-expiry ${expiry.urgent ? 'urgent' : ''}`}><Clock3 size={14} /> {expiry.text}</span>}
          <Link className="of-cta" to="/hotels">Book with this offer <ArrowRight size={16} /></Link>
        </div>
      </div>
    </article>
  );
}

export default function OffersPage() {
  const [offers, setOffers] = useState([]);
  const [suppressedCount, setSuppressedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [copiedCode, setCopiedCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { visible, suppressedCount: hidden } = partitionOffers(await publicApi.offers());
      setOffers(visible);
      setSuppressedCount(hidden);
    } catch (err) {
      setError(extractError(err, 'We could not load the offers right now.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!copiedCode) return undefined;
    const timer = window.setTimeout(() => setCopiedCode(''), 2200);
    return () => window.clearTimeout(timer);
  }, [copiedCode]);

  const copyCode = (code) => {
    if (!navigator.clipboard?.writeText) {
      toast.error('Could not copy the code. Please copy it manually.');
      return;
    }
    navigator.clipboard.writeText(code)
      .then(() => { setCopiedCode(code); toast.success('Offer code copied.'); })
      .catch(() => toast.error('Could not copy the code.'));
  };

  const availableFilters = useMemo(
    () => FILTERS.filter((item) => item.id === 'all' || offers.some(item.test)),
    [offers]
  );
  const activeFilter = availableFilters.find((item) => item.id === filter) || FILTERS[0];
  const filtered = offers.filter(activeFilter.test);
  const [featured, ...rest] = filtered;

  if (loading) return <PageLoader message="Gathering the latest offers..." />;
  if (error) return <section className="wrap page-section"><ErrorState message={error} onRetry={load} /></section>;

  return (
    <div className="of-page">
      <section className="of-hero">
        <div className="wrap of-hero-inner">
          <span className="of-eyebrow"><Sparkles size={14} /> Thoughtful little extras</span>
          <h1>Offers for your <em>next escape.</em></h1>
          <p>Handpicked savings on stays across India. Copy a code, book your hotel and see your discount before you pay.</p>
          <div className="of-hero-chips">
            {offers.length > 0 && <span><BadgePercent size={16} /> {offers.length} active offer{offers.length === 1 ? '' : 's'}</span>}
            <span><Ticket size={16} /> Apply at checkout</span>
            <span><ShieldCheck size={16} /> Verified before you pay</span>
          </div>
        </div>
      </section>

      <section className="wrap of-content">
        {suppressedCount > 0 && offers.length > 0 && (
          <p className="of-note" role="status">Some current offers are unavailable. Please check back soon.</p>
        )}

        {offers.length > 0 ? (
          <>
            {availableFilters.length > 2 && (
              <div className="of-filters" role="group" aria-label="Filter offers">
                {availableFilters.map((item) => (
                  <button type="button" key={item.id} className={activeFilter.id === item.id ? 'active' : ''} aria-pressed={activeFilter.id === item.id} onClick={() => setFilter(item.id)}>
                    {item.label}
                  </button>
                ))}
              </div>
            )}
            {featured && <OfferTicket offer={featured} featured copiedCode={copiedCode} onCopy={copyCode} />}
            {rest.length > 0 && (
              <div className="of-grid">
                {rest.map((offer) => <OfferTicket key={offer.code} offer={offer} copiedCode={copiedCode} onCopy={copyCode} />)}
              </div>
            )}
          </>
        ) : (
          <div className="of-empty">
            <span><Ticket size={30} /></span>
            <h2>{suppressedCount > 0 ? 'No offers to show right now.' : 'There are no current offers.'}</h2>
            <p>{suppressedCount > 0 ? 'Please check back soon for the latest offers.' : 'Come back soon for something special.'}</p>
            <Link className="of-cta" to="/hotels">Explore Hotels <ArrowRight size={16} /></Link>
          </div>
        )}

        <section className="of-steps" aria-labelledby="of-steps-title">
          <div className="of-steps-head">
            <span className="of-eyebrow dark">Simple as that</span>
            <h2 id="of-steps-title">How to use an offer</h2>
          </div>
          <ol>
            {STEPS.map(({ Icon, title, text }, index) => (
              <li key={title}>
                <span className="of-step-no">{index + 1}</span>
                <Icon size={22} />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <p className="of-terms">Offer eligibility, minimum booking amounts and the final discount are confirmed on the checkout page when you book.</p>
      </section>
    </div>
  );
}