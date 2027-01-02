import { ArrowLeft, Check, Printer } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { PageLoader } from "../../components/ui/LoadingState.jsx";
import PriceBreakdown from "../../components/ui/PriceBreakdown.jsx";
import StatusBadge from "../../components/ui/StatusBadge.jsx";
import { bookingService } from "../../services/bookingService.js";
import { extractError, formatDate, formatDateTime, inr } from "../../utils/format.js";
import { CustomerFrame } from "../components/CustomerFrame.jsx";

export function BookingDetailsPage() {
  const { id } = useParams();
  const [booking, setBooking] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setBooking(await bookingService.detail(id));
    } catch (err) {
      setError(extractError(err, "Booking details could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const loadInvoice = async () => {
    setInvoiceLoading(true);
    try {
      setInvoice(await bookingService.invoice(id));
      window.setTimeout(() => window.print(), 100);
    } catch (err) {
      toast.error(extractError(err, "Invoice is not available yet."));
    } finally {
      setInvoiceLoading(false);
    }
  };
  if (loading) return <PageLoader message="Loading booking details..." />;
  if (error)
    return (
      <CustomerFrame title="Booking details">
        <ErrorState message={error} onRetry={load} />
      </CustomerFrame>
    );
  return (
    <CustomerFrame
      title={booking?.hotel?.name || "Booking details"}
      description={`Booking ${booking?.bookingNumber || ""}`}
      actions={
        <Link to="/bookings" className="subtle-link">
          <ArrowLeft size={15} /> My bookings
        </Link>
      }
    >
      <div className="customer-columns">
        <div className="customer-panel">
          <div className="customer-inline">
            <StatusBadge status={booking?.bookingStatus} type="booking" />
            <span>Payment: {booking?.paymentStatus}</span>
          </div>
          <h2>{booking?.room?.name}</h2>
          <p>
            {[booking?.hotel?.city, booking?.hotel?.address?.line1]
              .filter(Boolean)
              .join(", ")}
          </p>
          <div className="customer-facts">
            <span>
              Check in<strong>{formatDate(booking?.checkIn)}</strong>
            </span>
            <span>
              Check out<strong>{formatDate(booking?.checkOut)}</strong>
            </span>
            <span>
              Rooms<strong>{booking?.roomQuantity}</strong>
            </span>
            <span>
              Guests
              <strong>
                {booking?.adults} adults · {booking?.children} children
              </strong>
            </span>
          </div>
          {booking?.guestDetails?.primary && (
            <section className="customer-subsection">
              <h3>Primary guest</h3>
              <p>{booking.guestDetails.primary.name}</p>
              <p>
                {booking.guestDetails.primary.email} ·{" "}
                {booking.guestDetails.primary.mobile}
              </p>
            </section>
          )}
          {booking?.guestDetails?.specialRequests && (
            <section className="customer-subsection">
              <h3>Special requests</h3>
              <p>{booking.guestDetails.specialRequests}</p>
            </section>
          )}
          {booking?.cancellation && (
            <section className="customer-subsection">
              <h3>Cancellation</h3>
              <p>
                {booking.cancellation.reason || booking.cancellation.status}
              </p>
            </section>
          )}
          {booking?.cancellationRequest && (
            <section className="customer-subsection">
              <h3>Cancellation request</h3>
              <p>Status: {booking.cancellationRequest.status}</p>
              <p>{booking.cancellationRequest.reason}</p>
            </section>
          )}
          <div className="customer-actions">
            {["confirmed", "pending", "payment_pending"].includes(
              booking?.bookingStatus,
            ) && (
              <Link className="huw-btn line" to={`/bookings/${id}/cancel`}>
                Cancellation options
              </Link>
            )}
            <Link className="huw-btn line" to="/support">
              Contact support
            </Link>
            {booking?.noShow && (
              <Link
                className="huw-btn line"
                to={`/support?noShowDispute=1&bookingId=${encodeURIComponent(id)}`}
              >
                Dispute no-show
              </Link>
            )}
            {booking?.invoiceNumber && (
              <button
                className="huw-btn"
                type="button"
                onClick={loadInvoice}
                disabled={invoiceLoading}
              >
                <Printer size={15} />{" "}
                {invoiceLoading ? "Loading invoice…" : "View & print invoice"}
              </button>
            )}
          </div>
          {booking?.invoiceNumber && (
            <p className="customer-muted">
              Invoice {booking.invoiceNumber} (rendered from server JSON data).
            </p>
          )}
        </div>
        <aside className="customer-panel customer-summary">
          <span className="eyebrow">Price from booking</span>
          <PriceBreakdown
            quote={
              booking?.price && {
                ...booking.price,
                rooms: booking.roomQuantity,
                nights: booking.nights,
              }
            }
          />
          <p className="customer-muted">
            This is the price snapshot attached to this booking.
          </p>
        </aside>
      </div>
      {invoice && (
        <div
          className="customer-panel invoice-print"
          aria-label="Booking invoice"
          style={{ marginTop: 24, padding: 28, border: "1px solid #cbd5e1" }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 12,
              borderBottom: "2px solid #102A43",
              paddingBottom: 14,
              marginBottom: 16,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 24 }}>
                Hotel<span style={{ color: "#FF8A34" }}>UpWala</span> Invoice
              </h2>
              <p style={{ margin: "4px 0 0", fontSize: 13 }}>
                Invoice #: <b>{invoice.invoiceNumber}</b> · Booking #:{" "}
                <b>{invoice.bookingNumber}</b>
              </p>
            </div>
            <div style={{ textAlign: "right", fontSize: 13 }}>
              <div>Issued: {formatDateTime(invoice.issuedAt)}</div>
              <div>
                Status:{" "}
                <b style={{ textTransform: "capitalize" }}>
                  {invoice.paymentStatus}
                </b>
              </div>
            </div>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 16,
              marginBottom: 18,
              fontSize: 13,
            }}
          >
            <div>
              <h4 style={{ margin: "0 0 6px" }}>Seller / Property</h4>
              <div>
                <b>{invoice.seller?.property}</b>
              </div>
              <div>Managed by: {invoice.seller?.businessName}</div>
              {invoice.seller?.gstin && (
                <div>GSTIN: {invoice.seller.gstin}</div>
              )}
              <div>
                {[invoice.seller?.city, invoice.seller?.state]
                  .filter(Boolean)
                  .join(", ")}
              </div>
            </div>
            <div>
              <h4 style={{ margin: "0 0 6px" }}>Guest / Buyer</h4>
              <div>
                <b>{invoice.buyer?.name}</b>
              </div>
              <div>{invoice.buyer?.email}</div>
              <div>{invoice.buyer?.mobile}</div>
            </div>
            <div>
              <h4 style={{ margin: "0 0 6px" }}>Stay</h4>
              <div>
                {invoice.stay?.roomType} × {invoice.stay?.rooms} room(s)
              </div>
              <div>
                {formatDate(invoice.stay?.checkIn)} →{" "}
                {formatDate(invoice.stay?.checkOut)} ({invoice.stay?.nights}{" "}
                night(s))
              </div>
              <div>
                {invoice.stay?.adults} adult(s)
                {invoice.stay?.children
                  ? `, ${invoice.stay.children} child(ren)`
                  : ""}
              </div>
            </div>
          </div>
          <table
            style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}
          >
            <thead>
              <tr
                style={{ borderBottom: "1px solid #cbd5e1", textAlign: "left" }}
              >
                <th style={{ padding: "8px 0" }}>Description</th>
                <th style={{ padding: "8px 0", textAlign: "right" }}>
                  Amount (INR)
                </th>
              </tr>
            </thead>
            <tbody>
              {(invoice.lines || []).map((line, i) => (
                <tr key={i} style={{ borderBottom: "1px solid #f1f5f9" }}>
                  <td style={{ padding: "8px 0" }}>{line.description}</td>
                  <td style={{ padding: "8px 0", textAlign: "right" }}>
                    {inr(line.amount)}
                  </td>
                </tr>
              ))}
              {(invoice.taxes || []).map((t, i) => (
                <tr
                  key={`tax-${i}`}
                  style={{ borderBottom: "1px solid #f1f5f9" }}
                >
                  <td style={{ padding: "8px 0" }}>
                    GST ({t.ratePercent}% on {inr(t.taxableAmount)})
                  </td>
                  <td style={{ padding: "8px 0", textAlign: "right" }}>
                    {inr(t.taxAmount)}
                  </td>
                </tr>
              ))}
              <tr style={{ borderBottom: "1px solid #f1f5f9" }}>
                <td style={{ padding: "8px 0" }}>Platform Fee</td>
                <td style={{ padding: "8px 0", textAlign: "right" }}>
                  {inr(invoice.platformFee)}
                </td>
              </tr>
              <tr
                style={{
                  borderTop: "2px solid #102A43",
                  fontWeight: 700,
                  fontSize: 16,
                }}
              >
                <td style={{ paddingTop: 10 }}>Total Payable</td>
                <td style={{ paddingTop: 10, textAlign: "right" }}>
                  {inr(invoice.totalAmount)}
                </td>
              </tr>
            </tbody>
          </table>
          {invoice.note && (
            <p
              className="customer-muted"
              style={{ marginTop: 14, fontSize: 12 }}
            >
              {invoice.note}
            </p>
          )}
        </div>
      )}
    </CustomerFrame>
  );
}
