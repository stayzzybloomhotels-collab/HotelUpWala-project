import { ArrowRight, CalendarX2, Check, ChevronDown, Clock3, HelpCircle, LifeBuoy, Lock, Mail, ScrollText, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { publicApi } from '../../services/publicService.js';
import { extractError } from '../../utils/format.js';
import ErrorState from '../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../components/ui/LoadingState.jsx';
import '../../styles/customer/content-pages.css';

const pageConfig = {
  'privacy-policy': { title: 'Privacy policy', eyebrow: 'The details', slug: 'privacy-policy', path: '/privacy-policy', Icon: Lock, label: 'Privacy' },
  'terms-conditions': { title: 'Terms & conditions', eyebrow: 'The details', slug: 'terms-conditions', path: '/terms-conditions', Icon: ScrollText, label: 'Terms' },
  'cancellation-policy': { title: 'Cancellation policy', eyebrow: 'The details', slug: 'cancellation-policy', path: '/cancellation-policy', Icon: CalendarX2, label: 'Cancellation' },
};

function HelpBanner({ title = 'Still need a hand?', text = 'Our team is happy to help with anything we haven’t covered.' }) {
  return (
    <div className="cp-help">
      <div>
        <h2>{title}</h2>
        <p>{text}</p>
      </div>
      <div className="cp-help-actions">
        <Link className="cp-btn gold" to="/contact"><Mail size={16} /> Contact us</Link>
        <Link className="cp-btn outline" to="/support"><LifeBuoy size={16} /> Booking support</Link>
      </div>
    </div>
  );
}

function FaqView({ faqs }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const categories = useMemo(() => [...new Set(faqs.map((faq) => faq.category).filter(Boolean))], [faqs]);
  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    return faqs.filter((faq) => (category === 'all' || faq.category === category)
      && (!text || `${faq.question} ${faq.answer}`.toLowerCase().includes(text)));
  }, [faqs, query, category]);

  return (
    <div className="cp-page">
      <section className="cp-hero">
        <div className="wrap cp-hero-inner">
          <span className="cp-eyebrow"><HelpCircle size={14} /> A few helpful answers</span>
          <h1>Frequently asked <em>questions.</em></h1>
          <p>Need a hand? Start here, or <Link to="/contact">get in touch with us</Link>.</p>
          {faqs.length > 0 && (
            <label className="cp-search">
              <Search size={18} />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search questions, e.g. refund or check-in"
                aria-label="Search frequently asked questions"
              />
              {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search"><X size={16} /></button>}
            </label>
          )}
        </div>
      </section>

      <section className="wrap cp-faq-wrap">
        {faqs.length === 0 ? (
          <div className="cp-empty">
            <span><HelpCircle size={30} /></span>
            <h2>No questions have been published yet.</h2>
            <Link className="cp-btn gold" to="/contact">Ask us directly <ArrowRight size={16} /></Link>
          </div>
        ) : (
          <>
            {categories.length > 0 && (
              <div className="cp-cats" role="group" aria-label="Filter by topic">
                {['all', ...categories].map((item) => (
                  <button type="button" key={item} className={category === item ? 'active' : ''} aria-pressed={category === item} onClick={() => setCategory(item)}>
                    {item === 'all' ? 'All topics' : item}
                  </button>
                ))}
              </div>
            )}
            <p className="cp-count" role="status">{filtered.length} {filtered.length === 1 ? 'answer' : 'answers'}{query.trim() ? ` for “${query.trim()}”` : ''}</p>
            {filtered.length > 0 ? (
              <div className="cp-faq-list">
                {filtered.map((faq) => (
                  <details className="cp-faq" key={faq.id || faq._id || faq.question}>
                    <summary>
                      <span>{faq.question}</span>
                      <i aria-hidden="true"><ChevronDown size={18} /></i>
                    </summary>
                    <div className="cp-faq-answer">
                      <p>{faq.answer}</p>
                      {faq.category && <span className="cp-tag">{faq.category}</span>}
                    </div>
                  </details>
                ))}
              </div>
            ) : (
              <div className="cp-empty">
                <span><Search size={28} /></span>
                <h2>No matching questions.</h2>
                <p>Try a different word, or ask our team directly.</p>
                <button type="button" className="cp-btn ghost" onClick={() => { setQuery(''); setCategory('all'); }}>Clear filters</button>
              </div>
            )}
          </>
        )}
        <HelpBanner />
      </section>
    </div>
  );
}

function PolicyView({ type, page }) {
  const config = pageConfig[type];
  const content = page?.content?.trim();
  const sections = useMemo(() => (page?.sections || []).filter((section) => section.visible !== false && section.title), [page]);
  const [active, setActive] = useState('sec-0');
  const updated = page?.updatedAt ? new Date(page.updatedAt) : null;
  const updatedText = updated && !Number.isNaN(updated.getTime())
    ? updated.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : '';

  useEffect(() => {
    if (!sections.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const first = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (first) setActive(first.target.id);
    }, { rootMargin: '-110px 0px -60% 0px' });
    sections.forEach((_, index) => {
      const element = document.getElementById(`sec-${index}`);
      if (element) observer.observe(element);
    });
    return () => observer.disconnect();
  }, [sections]);

  const hasContent = Boolean(content) || sections.length > 0;

  return (
    <div className="cp-page">
      <section className="cp-hero cp-hero-compact">
        <div className="wrap cp-hero-inner">
          <span className="cp-eyebrow"><config.Icon size={14} /> {config.eyebrow}</span>
          <h1>{page?.title || config.title}</h1>
          {updatedText && <p className="cp-updated"><Clock3 size={15} /> Last updated {updatedText}</p>}
        </div>
      </section>

      <section className={`wrap cp-policy ${sections.length > 0 ? 'has-toc' : ''}`}>
        {sections.length > 0 && (
          <aside className="cp-toc" aria-label="On this page">
            <div className="cp-card">
              <h2>On this page</h2>
              <nav>
                {sections.map((section, index) => (
                  <a
                    key={section.key || section.title}
                    href={`#sec-${index}`}
                    className={active === `sec-${index}` ? 'active' : ''}
                    onClick={(event) => {
                      event.preventDefault();
                      document.getElementById(`sec-${index}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      setActive(`sec-${index}`);
                    }}
                  >
                    <span>{String(index + 1).padStart(2, '0')}</span>{section.title}
                  </a>
                ))}
              </nav>
            </div>
            <div className="cp-card cp-others">
              <h2>Other policies</h2>
              {Object.entries(pageConfig).filter(([key]) => key !== type).map(([key, item]) => (
                <Link key={key} to={item.path}><item.Icon size={16} /> {item.label} <ArrowRight size={14} /></Link>
              ))}
            </div>
          </aside>
        )}

        <div className="cp-doc">
          {page?.isDemoContent && <p className="cp-demo" role="status">This page contains sample copy and should be reviewed before publication.</p>}
          {hasContent ? (
            <div className="cp-card cp-doc-card">
              {content && <div className="cp-intro">{content}</div>}
              {sections.map((section, index) => (
                <section className="cp-section" id={`sec-${index}`} key={section.key || section.title}>
                  <h2><span>{String(index + 1).padStart(2, '0')}</span>{section.title}</h2>
                  {section.body && <p>{section.body}</p>}
                  {section.items?.length > 0 && (
                    <ul>{section.items.map((item) => <li key={item}><Check size={16} /><span>{item}</span></li>)}</ul>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <div className="cp-empty">
              <span><ScrollText size={30} /></span>
              <h2>More information is on its way.</h2>
              <p>This page has not been published yet. Please contact our team if you need help.</p>
              <Link className="cp-btn gold" to="/contact">Contact us <ArrowRight size={16} /></Link>
            </div>
          )}
          <HelpBanner title="Questions about this policy?" text="If anything here is unclear, our team will be glad to explain." />
        </div>
      </section>
    </div>
  );
}

export default function ContentPage({ type }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await (type === 'faq' ? publicApi.faqs() : publicApi.cms(pageConfig[type].slug)));
    } catch (err) {
      setError(extractError(err, 'We could not load this page.'));
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <PageLoader message="Gathering the details..." />;
  if (error) return <section className="wrap page-section"><ErrorState message={error} onRetry={load} /></section>;
  if (type === 'faq') return <FaqView faqs={Array.isArray(data) ? data : []} />;
  return <PolicyView type={type} page={data} />;
}