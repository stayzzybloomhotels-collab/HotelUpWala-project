import { useEffect, useState } from "react";
import { Building2, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { vendorService } from "../../services/vendorService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { extractError, resolveMediaUrl } from "../../utils/format.js";
import { Card, ErrorBox, Loading, PageHeader, Status, Table, recordId, rowsFrom, useRemote } from "../components/shared.jsx";

export default function PropertiesPage() {
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get("propertyId") || "";
  const auth = useAuth('vendor');
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [propertyId]);
  const state = useRemote(
    () => vendorService.listHotels({ page, limit: 15, ...(propertyId ? { hotelId: propertyId } : {}) }),
    [page, propertyId],
  );
  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};
  const [busy, setBusy] = useState('');

  const toggleActive = async (hotel) => {
    const id = recordId(hotel);
    setBusy(id);
    try {
      await vendorService.setHotelActive(id, !hotel.isActive);
      toast.success(hotel.isActive ? 'Property paused.' : 'Property is active.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const remove = async (hotel) => {
    if (!window.confirm(`Delete “${hotel.hotelName || 'this property'}”? This cannot be undone.`)) return;
    const id = recordId(hotel);
    setBusy(id);
    try {
      await vendorService.deleteHotel(id);
      toast.success('Property removed.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy('');
    }
  };

  const columns = [
    {
      key: 'image',
      label: 'Photo',
      render: (hotel) => {
        const image = hotel.images?.find((item) => item.isPrimary) || hotel.images?.[0];
        return image?.url ? (
          <img
            src={resolveMediaUrl(image.url)}
            alt={`${hotel.hotelName || 'Property'} thumbnail`}
            style={{ width: 56, height: 42, borderRadius: 6, objectFit: 'cover' }}
          />
        ) : (
          <span
            aria-label="No property image"
            style={{ width: 56, height: 42, borderRadius: 6, display: 'grid', placeItems: 'center', background: '#f1f5f9', color: '#728094' }}
          >
            <Building2 size={18} />
          </span>
        );
      },
    },
    {
      key: 'hotelName',
      label: 'Property',
      render: (hotel) => (
        <Link className="v-link" to={`/vendor/properties/${recordId(hotel)}`}>
          {hotel.hotelName || 'Unnamed property'}
          <span className="v-table-sub">
            {[hotel.city, hotel.state].filter(Boolean).join(', ') || 'Location not set'}
          </span>
        </Link>
      ),
    },
    { key: 'propertyType', label: 'Type', render: (hotel) => hotel.propertyType || '—' },
    {
      key: 'approvalStatus',
      label: 'Review status',
      render: (hotel) => <Status value={hotel.approvalStatus || hotel.status} />,
    },
    {
      key: 'isActive',
      label: 'Visibility',
      render: (hotel) => <Status value={hotel.isActive ? 'active' : 'paused'} />,
    },
    {
      key: 'actions',
      label: '',
      render: (hotel) => (
        <div className="vendor-actions">
          <Link className="v-btn secondary small" title="View property" to={`/vendor/properties/${recordId(hotel)}`}>
            <Eye size={14} />
          </Link>
          {['draft', 'rejected'].includes(hotel.approvalStatus) && (
            <>
              <Link className="v-btn secondary small" title="Edit property" to={`/vendor/properties/${recordId(hotel)}/edit`}>
                <Pencil size={14} />
              </Link>
              <button
                className="v-btn secondary small"
                disabled={busy === recordId(hotel)}
                onClick={() => toggleActive(hotel)}
                title={hotel.isActive ? 'Pause property' : 'Activate property'}
              >
                {hotel.isActive ? 'Pause' : 'Activate'}
              </button>
              <button
                className="v-btn danger small"
                disabled={busy === recordId(hotel)}
                onClick={() => remove(hotel)}
                title="Delete property"
              >
                <Trash2 size={13} />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const isApprovedVendor = auth.vendor?.approvalStatus === 'approved';

  return (
    <>
      <PageHeader
        title="Properties"
        description="Keep your property details accurate and ready for guests."
        actions={
          isApprovedVendor ? (
            <Link className="v-btn" to="/vendor/properties/new">
              <Plus size={15} /> Add property
            </Link>
          ) : (
            <Link className="v-btn secondary" to="/vendor/onboarding">
              Complete KYC &amp; approval
            </Link>
          )
        }
      />
      {!isApprovedVendor && (
        <div className="v-alert" style={{ marginBottom: 16 }}>
          Your partner account is currently <b>{auth.vendor?.approvalStatus || 'pending'}</b>. You can
          create and submit properties once your KYC is verified and your vendor account is approved.
        </div>
      )}
      {state.loading ? (
        <Loading message="Loading your properties…" />
      ) : state.error ? (
        <ErrorBox message={state.error} onRetry={state.reload} />
      ) : (
        <Card>
          <Table
            columns={columns}
            rows={rows}
            empty={{
              icon: Building2,
              title: 'Your first listing starts here',
              description: 'Add a property to introduce your stay to travellers on HotelUpWala.',
              action: isApprovedVendor ? (
                <Link className="v-btn" to="/vendor/properties/new">
                  <Plus size={14} /> Add a property
                </Link>
              ) : null,
            }}
          />
          {(meta.totalPages > 1 || page > 1) && (
            <div className="v-pagination">
              <span>
                Page {meta.page || page}
                {meta.totalPages ? ` of ${meta.totalPages}` : ''}
              </span>
              <div>
                <button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>
                  Previous
                </button>
                <button
                  disabled={meta.totalPages ? page >= meta.totalPages : rows.length < 15}
                  onClick={() => setPage((v) => v + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
