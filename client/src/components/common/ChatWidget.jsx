import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Send, X } from 'lucide-react';
import { customerApi } from '../../services/apiClient.js';
import './ChatWidget.css';

const WELCOME = 'Namaste! Kis city me hotel chahiye? Booking ya cancellation ke sawaal bhi pooch sakte hain.';

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [messages, busy, error, open]);

  async function send(event) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;

    const history = messages.slice(-10).map((m) => ({ role: m.role, text: m.text.slice(0, 2000) }));
    setMessages((list) => [...list, { role: 'user', text: message }]);
    setText('');
    setError('');
    setBusy(true);
    try {
      const { data } = await customerApi.post('/chat', { message, history }, { timeout: 60000 });
      const { reply, hotels } = data.data;
      setMessages((list) => [...list, { role: 'model', text: reply, hotels }]);
    } catch (err) {
      // Drop the unanswered message so the history stays in user/model order.
      setMessages((list) => list.slice(0, -1));
      setText(message);
      setError(err.response?.data?.error?.message || 'Message nahi gaya. Dobara try karein.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="huw-chat-toggle" onClick={() => setOpen(true)} aria-label="Open chat">
        <MessageCircle size={26} />
      </button>
    );
  }

  return (
    <section className="huw-chat" aria-label="HotelUpWala assistant">
      <header className="huw-chat-head">
        <strong>HotelUpWala Assistant</strong>
        <button type="button" onClick={() => setOpen(false)} aria-label="Close chat">
          <X size={20} />
        </button>
      </header>

      <div className="huw-chat-body" aria-live="polite">
        <p className="huw-chat-msg model">{WELCOME}</p>
        {messages.map((m, i) => (
          <div key={i} className="huw-chat-turn">
            <p className={`huw-chat-msg ${m.role}`}>{m.text}</p>
            {m.hotels?.map((h) => (
              <Link key={h.link} to={h.link} className="huw-chat-hotel">
                {h.image && <img src={h.image} alt="" loading="lazy" />}
                <span>
                  <strong>{h.name}</strong>
                  <small>
                    {h.locality || h.city}
                    {h.pricePerNight ? ` · ₹${Math.round(h.pricePerNight)}/night` : ''}
                  </small>
                </span>
              </Link>
            ))}
          </div>
        ))}
        {busy && <p className="huw-chat-msg model">Typing…</p>}
        {error && <p className="huw-chat-error" role="alert">{error}</p>}
        <div ref={endRef} />
      </div>

      <form className="huw-chat-form" onSubmit={send}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Apna sawaal likhein…"
          maxLength={500}
          aria-label="Message"
        />
        <button type="submit" disabled={busy || !text.trim()} aria-label="Send">
          <Send size={18} />
        </button>
      </form>
      <small className="huw-chat-note">AI jawab galat ho sakta hai. Password, OTP ya card details na likhein.</small>
    </section>
  );
}