import { useEffect, useState } from "react";
import {
  CalendarDays,
  Search,
  RotateCcw,
  Eye,
  Users,
  Clock3,
  BedDouble,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { vendorService } from "../../services/vendorService.js";
import {
  Card,
  ErrorBox,
  Loading,
  PageHeader,
  Status,
  Table,
  displayDate,
  money,
  recordId,
  rowsFrom,
  useRemote,
} from "../components/shared.jsx";
import { istToday, pageSize, statuses } from "../utils/booking.js";

const quickViews = [
  { id: "all", label: "All bookings", icon: CalendarDays },
  { id: "todayCheckIn", label: "Today's arrivals", icon: Users },
  { id: "currentlyStaying", label: "Currently staying", icon: BedDouble },
  { id: "todayCheckOut", label: "Today's departures", icon: Clock3 },
  { id: "upcomingCheckOut", label: "Upcoming departures", icon: CalendarDays },
];

const statusLabel = (value = "") =>
  value.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());

const emptyFilters = { status: "", paymentStatus: "", q: "", from: "", to: "" };

// Ready-made starting points for the sidebar entries that reuse this page.
const presets = {
  upcoming: {
    title: "Upcoming Bookings",
    description: "Confirmed reservations with future check-ins.",
    filters: () => ({ status: "confirmed", from: istToday() }),
  },
  cancelled: {
    title: "Cancelled Bookings",
    description: "Cancelled reservations and their status.",
    filters: () => ({ status: "cancelled" }),
  },
};

export default function BookingsPage({ preset: presetKey = "" }) {
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get("propertyId") || "";
  const preset = presets[presetKey];
  const urlStatus = searchParams.get("status") || "";
  const [baseFilters] = useState(() => ({ ...emptyFilters, ...(preset?.filters() || {}) }));
  const [filters, setFilters] = useState(() =>
    // Deep links such as /vendor/bookings?status=pending open the list already filtered.
    !preset && statuses.includes(urlStatus)
      ? { ...baseFilters, status: urlStatus }
      : baseFilters,
  );
  const [searchText, setSearchText] = useState(filters.q);

  const [view, setView] = useState("all");
  const [page, setPage] = useState(1);

  // Wait for a short pause in typing before searching, instead of calling the API on every keystroke.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.q === searchText ? current : { ...current, q: searchText }));
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  useEffect(() => setPage(1), [propertyId]);

  // Keep the status filter in step when the link changes (e.g. sidebar "All Bookings" after a ?status= link).
  useEffect(() => {
    if (preset) return;
    const next = statuses.includes(urlStatus) ? urlStatus : "";
    setFilters((current) => (current.status === next ? current : { ...current, status: next }));
    setPage(1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlStatus]);

  const params = {
    page,
    limit: pageSize,
    ...(filters.status && { status: filters.status }),
    ...(filters.paymentStatus && { paymentStatus: filters.paymentStatus }),
    ...(filters.q.trim() && { q: filters.q.trim() }),
    ...(filters.from && { from: filters.from }),
    ...(filters.to && { to: filters.to }),
    ...(propertyId && { hotelId: propertyId }),
    ...(view !== "all" && { [view]: true }),
  };

  const state = useRemote(
    () => vendorService.listBookings(params),
    [
      page,
      filters.status,
      filters.paymentStatus,
      filters.q,
      filters.from,
      filters.to,
      view,
      propertyId,
    ]
  );

  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  const changeView = (value) => {
    setView(value);
    setPage(1);
  };

  const clearFilters = () => {
    setFilters(baseFilters);
    setSearchText(baseFilters.q);
    setView("all");
    setPage(1);
  };

  const hasFilters =
    Object.keys(emptyFilters).some((key) => filters[key] !== baseFilters[key]) ||
    searchText !== filters.q ||
    view !== "all";

  const columns = [
    {
      key: "booking",
      label: "BOOKING / GUEST",
      render: (row) => (
        <div className="vb-booking-primary">
          <Link
            className="vb-booking-number"
            to={`/vendor/bookings/${recordId(row)}`}
          >
            {row.bookingNumber || recordId(row)}
          </Link>
          <span className="vb-booking-sub">
            {row.guest?.primary?.name ||
              (row.guest?.masked ? "Guest details locked" : "Guest name unavailable")}
          </span>
          {row.guest?.primary?.mobile && (
            <span className="vb-booking-sub">
              {row.guest.primary.mobile}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "property",
      label: "PROPERTY / ROOM",
      render: (row) => (
        <div className="vb-booking-primary">
          <strong>
            {row.hotelName || row.hotel?.hotelName || "Property"}
          </strong>
          <span className="vb-booking-sub">
            {row.roomName || row.room?.roomName || "Room details unavailable"}
          </span>
          <span className="vb-booking-sub">
            {row.roomQuantity ?? row.rooms ?? 1} room(s)
          </span>
        </div>
      ),
    },
    {
      key: "stay",
      label: "CHECK-IN / CHECK-OUT",
      render: (row) => (
        <div className="vb-booking-primary">
          <strong>{displayDate(row.checkIn)}</strong>
          <span className="vb-booking-sub">
            Check-out: {displayDate(row.checkOut)}
          </span>
          {row.nights != null && (
            <span className="vb-booking-sub">
              {row.nights} night(s)
            </span>
          )}
        </div>
      ),
    },
    {
      key: "bookingStatus",
      label: "BOOKING STATUS",
      render: (row) => <Status value={row.bookingStatus} />,
    },
    {
      key: "paymentStatus",
      label: "PAYMENT",
      render: (row) => (
        <div className="vb-booking-primary">
          {row.paymentStatus ? (
            <Status value={row.paymentStatus} />
          ) : (
            <span className="vb-booking-sub">Not available</span>
          )}
          <strong className="vb-booking-amount">
            {money(
              row.pricing?.totalAmount ??
                row.totalAmount ??
                0
            )}
          </strong>
        </div>
      ),
    },
    {
      key: "action",
      label: "",
      render: (row) => (
        <Link
          className="v-btn secondary small vb-detail-button"
          to={`/vendor/bookings/${recordId(row)}`}
        >
          <Eye size={14} />
          View
        </Link>
      ),
    },
  ];

  return (
    <div className="vb-page">
      <PageHeader
        title={preset?.title || "Bookings & Reservations"}
        description={
          preset?.description ||
          "Manage guest reservations, arrivals, departures and booking payments."
        }
      />

      <div className="vb-overview">
        <div className="vb-overview-icon">
          <CalendarDays size={21} />
        </div>
        <div>
          <span>Reservations in current results</span>
          <strong>{meta.total ?? rows.length}</strong>
          <small>
            Showing {rows.length} booking(s) on this page
          </small>
        </div>
      </div>

      <div className="vb-quick-views">
        {quickViews.map((item) => {
          const Icon = item.icon;
          return (
            <button
              type="button"
              key={item.id}
              className={`vb-quick-tab ${view === item.id ? "active" : ""}`}
              onClick={() => changeView(item.id)}
            >
              <Icon size={16} />
              {item.label}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="vb-filter-heading">
          <div>
            <h3>Reservation list</h3>
            <p>Search and filter your property bookings.</p>
          </div>
          {hasFilters && (
            <button
              type="button"
              className="vb-reset-button"
              onClick={clearFilters}
            >
              <RotateCcw size={14} />
              Clear filters
            </button>
          )}
        </div>

        <div className="vb-filters">
          <label className="vb-search-box">
            <Search size={17} />
            <input
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search booking ID or guest name"
              aria-label="Search booking ID or guest name"
            />
          </label>

          <select
            value={filters.status}
            onChange={(event) =>
              updateFilter("status", event.target.value)
            }
            aria-label="Filter booking status"
          >
            <option value="">All booking statuses</option>
            {statuses.map((status) => (
              <option value={status} key={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>

          <select
            value={filters.paymentStatus}
            onChange={(event) =>
              updateFilter("paymentStatus", event.target.value)
            }
            aria-label="Filter payment status"
          >
            <option value="">All payment statuses</option>
            {[
              "unpaid",
              "pending",
              "paid",
              "failed",
              "refunded",
              "partially_refunded",
            ].map((status) => (
              <option value={status} key={status}>
                {statusLabel(status)}
              </option>
            ))}
          </select>

          <label className="vb-date-filter">
            <span>Check-in from</span>
            <input
              type="date"
              value={filters.from}
              onChange={(event) =>
                updateFilter("from", event.target.value)
              }
            />
          </label>

          <label className="vb-date-filter">
            <span>Check-in to</span>
            <input
              type="date"
              min={filters.from || undefined}
              value={filters.to}
              onChange={(event) =>
                updateFilter("to", event.target.value)
              }
            />
          </label>
        </div>

        {state.loading ? (
          <Loading message="Loading reservations..." />
        ) : state.error ? (
          <ErrorBox
            message={state.error}
            onRetry={state.reload}
          />
        ) : (
          <>
            <Table
              columns={columns}
              rows={rows}
              empty={{
                icon: CalendarDays,
                title: "No reservations found",
                description:
                  hasFilters
                    ? "Try changing or clearing your filters."
                    : "New guest reservations will appear here.",
              }}
            />

            <div className="vb-pagination">
              <span>
                {meta.total ?? rows.length} reservation(s)
                {" · "}
                Page {meta.page || page}
                {meta.totalPages
                  ? ` of ${meta.totalPages}`
                  : ""}
              </span>

              <div>
                <button
                  type="button"
                  disabled={page <= 1 || state.loading}
                  onClick={() => setPage((current) => current - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={
                    state.loading ||
                    (meta.totalPages
                      ? page >= meta.totalPages
                      : rows.length < pageSize)
                  }
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}