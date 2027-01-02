import { ArrowLeft, ArrowRight, Send } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import EmptyState from "../../components/ui/EmptyState.jsx";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { PageLoader } from "../../components/ui/LoadingState.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { bookingService } from "../../services/bookingService.js";
import { engagementService } from "../../services/engagementService.js";
import { extractError, formatDateTime } from "../../utils/format.js";
import { valueOf, listOf, bookingIdFrom } from "../utils/customerUtils.js";
import { CustomerFrame } from "../components/CustomerFrame.jsx";

export function SupportPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const disputeBookingId = searchParams.get("noShowDispute") === "1"
    ? searchParams.get("bookingId") || ""
    : "";
  const [tickets, setTickets] = useState([]);
  const [ticket, setTicket] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [form, setForm] = useState({
    subject: disputeBookingId ? "No-show dispute" : "",
    message: "",
    category: "booking",
    bookingId: disputeBookingId,
  });
  const [reply, setReply] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (id) setTicket(await engagementService.getTicket("customer", id));
      else {
        const [ticketData, bookingData] = await Promise.all([
          engagementService.myTickets("customer", { page: 1, limit: 50 }),
          bookingService.list({ page: 1, limit: 50, status: "all" }),
        ]);
        setTickets(listOf(ticketData));
        setBookings(listOf(bookingData));
      }
    } catch (err) {
      setError(extractError(err, "Support information could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const createTicket = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const created = disputeBookingId
        ? await engagementService.createNoShowDispute({
            bookingId: disputeBookingId,
            message: form.message,
          })
        : await engagementService.createTicket("customer", {
            ...form,
            ...(form.bookingId ? { bookingId: form.bookingId } : {}),
          });
      toast.success("Support request submitted.");
      if (valueOf(created)) navigate(`/support/${valueOf(created)}`);
      else {
        setForm({
          subject: "",
          message: "",
          category: "booking",
          bookingId: "",
        });
        await load();
      }
    } catch (err) {
      setError(
        extractError(err, "Your support request could not be submitted."),
      );
    } finally {
      setBusy(false);
    }
  };
  const sendReply = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      setTicket(await engagementService.replyTicket("customer", id, reply));
      setReply("");
    } catch (err) {
      setError(extractError(err, "Your message could not be sent."));
    } finally {
      setBusy(false);
    }
  };
  const closeRequest = async () => {
    setBusy(true);
    setError("");
    try {
      await engagementService.closeTicket("customer", id);
      await load();
      toast.success("Support request closed.");
    } catch (err) {
      setError(extractError(err, "This request could not be closed."));
    } finally {
      setBusy(false);
    }
  };
  if (loading) return <PageLoader message="Opening customer support..." />;
  if (error && !id && !tickets.length)
    return (
      <CustomerFrame title="Help & support">
        <ErrorState message={error} onRetry={load} />
      </CustomerFrame>
    );
  if (id)
    return (
      <CustomerFrame
        title={ticket?.subject || "Support conversation"}
        description={ticket?.ticketNumber}
        actions={
          <Link to="/support" className="subtle-link">
            <ArrowLeft size={15} /> All requests
          </Link>
        }
      >
        {error && <ErrorState message={error} onRetry={load} />}
        {ticket && (
          <>
            <div className="customer-panel ticket-meta">
              <StatusBadge status={ticket.status} />
              <span>{ticket.category}</span>
              <span>Created {formatDateTime(ticket.createdAt)}</span>
            </div>
            <div className="ticket-messages">
              {(ticket.messages || []).map((msg, index) => (
                <article
                  className={`ticket-message ${msg.senderRole === "customer" ? "from-customer" : ""}`}
                  key={msg._id || index}
                >
                  <strong>
                    {msg.senderRole === "customer"
                      ? "You"
                      : msg.senderRole || "Support"}
                  </strong>
                  <p>{msg.message}</p>
                  <time>{formatDateTime(msg.createdAt)}</time>
                </article>
              ))}
            </div>
            {ticket.status !== "closed" && (
              <>
                <form
                  className="customer-panel customer-form"
                  onSubmit={sendReply}
                >
                  <label>
                    Reply
                    <textarea
                      className="huw-textarea"
                      rows="3"
                      value={reply}
                      onChange={(e) => setReply(e.target.value)}
                      minLength="2"
                      maxLength="3000"
                      required
                    />
                  </label>
                  <button className="huw-btn" type="submit" disabled={busy}>
                    <Send size={15} /> Send reply
                  </button>
                </form>
                <button
                  className="text-button danger-text"
                  type="button"
                  disabled={busy}
                  onClick={closeRequest}
                >
                  Close this request
                </button>
              </>
            )}
            {ticket.status === "closed" && (
              <div className="customer-note">
                This support request is closed. Create a new request if you need
                more help.
              </div>
            )}
          </>
        )}
      </CustomerFrame>
    );
  return (
    <CustomerFrame
      title="Help & support"
      description="Send a question to our support team and follow its status."
    >
      {error && <ErrorState message={error} onRetry={load} />}
      <div className="customer-support-layout">
        <form className="customer-panel customer-form" onSubmit={createTicket}>
          <h2>Start a support request</h2>
          {disputeBookingId && (
            <p className="customer-note">
              This request will be sent as a no-show dispute for the selected booking.
            </p>
          )}
          <label>
            Subject
            <input
              className="huw-input"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              minLength="5"
              maxLength="150"
              readOnly={Boolean(disputeBookingId)}
              required
            />
          </label>
          <label>
            Category
            <select
              className="huw-select"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {[
                "booking",
                "payment",
                "refund",
                "property",
                "account",
                "other",
              ].map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </select>
          </label>
          <label>
            Related booking (optional)
            <select
              className="huw-select"
              value={form.bookingId}
              onChange={(e) => setForm({ ...form, bookingId: e.target.value })}
              disabled={Boolean(disputeBookingId)}
            >
              <option value="">No booking selected</option>
              {bookings.map((item) => (
                <option key={bookingIdFrom(item)} value={bookingIdFrom(item)}>
                  {item.bookingNumber} · {item.hotel?.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            How can we help?
            <textarea
              className="huw-textarea"
              rows="5"
              value={form.message}
              onChange={(e) => setForm({ ...form, message: e.target.value })}
              minLength="10"
              maxLength="3000"
              required
            />
          </label>
          <button className="huw-btn" type="submit" disabled={busy}>
            {busy ? "Sending…" : "Send request"}
          </button>
        </form>
        <section>
          <h2>Your support requests</h2>
          {tickets.length ? (
            <div className="customer-ticket-list">
              {tickets.map((item) => (
                <Link
                  className="customer-panel ticket-link"
                  key={valueOf(item)}
                  to={`/support/${valueOf(item)}`}
                >
                  <span>
                    <b>{item.subject}</b>
                    <small>
                      {item.ticketNumber} · {formatDateTime(item.updatedAt)}
                    </small>
                  </span>
                  <StatusBadge status={item.status} />
                  <ArrowRight size={16} />
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState
              title="No support requests"
              description="Your requests will show up here."
            />
          )}
        </section>
      </div>
    </CustomerFrame>
  );
}
