import { ArrowRight, CheckCircle2, Handshake, HelpCircle, LifeBuoy, Mail, MapPin, MessageSquare, Phone, Send, Tag, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { publicApi } from '../../services/publicService.js';
import { extractError } from '../../utils/format.js';
import { contactSchema } from '../../validations/schemas.js';
import '../../styles/customer/about-contact.css';

const TOPICS = ['Booking help', 'Cancellation & refund', 'Payment issue', 'List my hotel', 'Feedback'];
const EMPTY = { name: '', email: '', mobile: '', subject: '', message: '' };

export default function ContactPage() {
  const [searchParams] = useSearchParams();
  const [values, setValues] = useState({ ...EMPTY, subject: searchParams.get('subject') || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    const subjectParam = searchParams.get('subject');
    if (subjectParam) setValues((current) => ({ ...current, subject: subjectParam }));
  }, [searchParams]);

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const parsed = contactSchema.safeParse(values);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Check the information you entered.');
      return;
    }
    setBusy(true);
    try {
      await publicApi.contact({ ...parsed.data, mobile: parsed.data.mobile || undefined });
      toast.success('Your message has been received. Thank you for reaching out.');
      setValues(EMPTY);
      setSent(true);
    } catch (err) {
      const message = extractError(err, 'We could not send your message right now.');
      setError(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ct-page">
      <section className="ct-hero">
        <div className="wrap">
          <span className="ab-eyebrow"><MessageSquare size={14} /> We’re here to help</span>
          <h1>Tell us what’s on your <em>mind.</em></h1>
          <p>Questions, feedback, or a note about your next trip—we’d love to hear from you.</p>
        </div>
      </section>

      <section className="wrap ct-layout">
        <div className="ct-card ct-form-card">
          {sent ? (
            <div className="ct-success" role="status">
              <span><CheckCircle2 size={38} /></span>
              <h2>Message received</h2>
              <p>Thank you for reaching out. Our team will get back to you soon.</p>
              <div className="ct-success-actions">
                <button type="button" className="ab-btn gold" onClick={() => setSent(false)}>Send another message</button>
                <Link className="ab-btn outline-dark" to="/hotels">Explore hotels</Link>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} noValidate>
              <h2>Send us a message</h2>
              <p className="ct-sub">Choose a topic or write your own subject.</p>
              <div className="ct-topics" role="group" aria-label="Quick topics">
                {TOPICS.map((topic) => (
                  <button
                    type="button"
                    key={topic}
                    className={values.subject === topic ? 'active' : ''}
                    aria-pressed={values.subject === topic}
                    onClick={() => setValues((current) => ({ ...current, subject: topic }))}
                  >
                    {topic}
                  </button>
                ))}
              </div>

              {error && <p className="ct-error" role="alert">{error}</p>}

              <div className="ct-two">
                <label className="ct-field">
                  <span>Your name</span>
                  <span className="ct-input"><User size={17} /><input value={values.name} onChange={set('name')} autoComplete="name" placeholder="Full name" required /></span>
                </label>
                <label className="ct-field">
                  <span>Email address</span>
                  <span className="ct-input"><Mail size={17} /><input type="email" value={values.email} onChange={set('email')} autoComplete="email" placeholder="you@example.com" required /></span>
                </label>
              </div>
              <div className="ct-two">
                <label className="ct-field">
                  <span>Mobile number <em>(optional)</em></span>
                  <span className="ct-input"><Phone size={17} /><input type="tel" value={values.mobile} onChange={set('mobile')} autoComplete="tel" placeholder="10-digit mobile number" /></span>
                </label>
                <label className="ct-field">
                  <span>Subject</span>
                  <span className="ct-input"><Tag size={17} /><input value={values.subject} onChange={set('subject')} placeholder="What is this about?" required /></span>
                </label>
              </div>
              <label className="ct-field">
                <span>How can we help?</span>
                <textarea rows="6" value={values.message} onChange={set('message')} placeholder="Share a few details so we can help faster." required />
              </label>
              <button className="ct-submit" disabled={busy}>
                {busy ? 'Sending…' : <>Send your message <Send size={16} /></>}
              </button>
            </form>
          )}
        </div>

        <aside className="ct-side">
          <div className="ct-info">
            <span className="ab-eyebrow">Get in touch</span>
            <h2>A real person, ready to help.</h2>
            <ul>
              <li><span><Mail size={19} /></span><p><b>Email</b>Use the contact form and our team will be in touch.</p></li>
              <li><span><Phone size={19} /></span><p><b>Phone</b>Reach us using the support number shared with your booking.</p></li>
              <li><span><MapPin size={19} /></span><p><b>Hotel partners</b>Looking to list a property? Tell us a little about it.</p></li>
            </ul>
          </div>
          <div className="ct-card ct-quick">
            <h3>Looking for something faster?</h3>
            <Link to="/faq"><HelpCircle size={18} /><span><b>Browse FAQs</b>Quick answers to common questions</span><ArrowRight size={16} /></Link>
            <Link to="/support"><LifeBuoy size={18} /><span><b>Booking support</b>Help with an existing booking</span><ArrowRight size={16} /></Link>
            <Link to="/vendor/register"><Handshake size={18} /><span><b>List your property</b>Join as a hotel partner</span><ArrowRight size={16} /></Link>
          </div>
        </aside>
      </section>
    </div>
  );
}