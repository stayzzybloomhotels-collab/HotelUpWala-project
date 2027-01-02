import { useState } from "react";
import { ArrowLeft, ArrowRight, Building2, ImagePlus, Send, Star, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { vendorService } from "../../services/vendorService.js";
import { engagementService } from "../../services/engagementService.js";
import { extractError, resolveMediaUrl } from "../../utils/format.js";
import { Card, CardBody, ErrorBox, Field, Loading, PageHeader, recordId, Status, useRemote } from "../components/shared.jsx";
import { Detail } from "../components/PropertyDetail.jsx";
import { hotelFrom } from "../utils/hotelResponse.js";

export function PropertyDetailPage() {
  const { hotelId } = useParams();
  const navigate = useNavigate();
  const state = useRemote(() => vendorService.getHotel(hotelId), [hotelId]);
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionMessage, setCorrectionMessage] = useState('');
  const hotel = hotelFrom(state.data);
  const rooms = state.data?.rooms || [];
  const listingEditable = ['draft', 'rejected'].includes(hotel.approvalStatus);
  const canEditImages = listingEditable;

  const submit = async () => {
    setBusy(true);
    try {
      await vendorService.submitHotel(hotelId);
      toast.success('Property submitted for review.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const uploadImages = async (event) => {
    const files = event.target.files;
    if (!files?.length) return;
    setBusy(true);
    setUploadPct(0);
    try {
      await vendorService.uploadHotelImages(hotelId, files, (e) => {
        if (e.total) setUploadPct(Math.round((e.loaded * 100) / e.total));
      });
      toast.success('Property images uploaded.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
      setUploadPct(0);
      event.target.value = '';
    }
  };

  const setCategory = async (imageId, category) => {
    try {
      await vendorService.arrangeHotelImages(hotelId, { categories: { [imageId]: category } });
      toast.success('Photo category saved.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    }
  };

  const setPrimary = async (imageId) => {
    setBusy(true);
    try {
      await vendorService.arrangeHotelImages(hotelId, { primaryImageId: imageId });
      toast.success('Primary photo updated.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const deleteImage = async (imageId) => {
    if (!window.confirm('Remove this image?')) return;
    setBusy(true);
    try {
      await vendorService.deleteHotelImage(hotelId, imageId);
      toast.success(hotel.approvalStatus === 'approved' ? 'Photo removal submitted for admin review.' : 'Image removed.');
      state.reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };
  const withdrawRequest = async (requestId) => {
    setBusy(true);
    try {
      await vendorService.withdrawHotelChange(hotelId, requestId);
      toast.success('Change request withdrawn.');
      state.reload();
    } catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };
  const submitCorrection = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const ticket = await engagementService.createTicket('vendor', {
        subject: `Property correction: ${hotel.hotelName}`.slice(0, 150),
        message: correctionMessage.trim(),
        category: 'property',
        hotelId,
      });
      toast.success('Correction request sent to support.');
      setCorrectionOpen(false);
      setCorrectionMessage('');
      const ticketId = recordId(ticket);
      if (ticketId) navigate(`/vendor/support/${ticketId}`);
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  if (state.loading) return <><PageHeader title="Property details" /><Loading /></>;
  if (state.error) return <><PageHeader title="Property details" /><ErrorBox message={state.error} onRetry={state.reload} /></>;

  const images = hotel.images || [];
  const checklist = [
    { ok: (hotel.description || '').length >= 50, label: 'Description (min 50 characters)' },
    { ok: images.length >= 3, label: `Photos (${images.length}/3 minimum)` },
    { ok: rooms.some((r) => r.active !== false), label: `Active room types (${rooms.length})` },
    { ok: typeof hotel.latitude === 'number', label: 'Map coordinates (latitude/longitude)' },
  ];

  return (
    <>
      <PageHeader
        title={hotel.hotelName || 'Property details'}
        description={[hotel.city, hotel.state].filter(Boolean).join(', ')}
        back={
          <Link className="vendor-auth-back" to="/vendor/properties">
            <ArrowLeft size={14} /> All properties
          </Link>
        }
        actions={
          <>
            {listingEditable && (
              <Link className="v-btn secondary" to={`/vendor/properties/${hotelId}/edit`}>
                Edit details
              </Link>
            )}
            <button type="button" className="v-btn secondary" onClick={() => setCorrectionOpen((open) => !open)}>Request a correction</button>
            <Link className="v-btn secondary" to={`/vendor/properties/${hotelId}/rooms`}>
              Manage rooms <ArrowRight size={14} />
            </Link>
            {['draft', 'rejected'].includes(hotel.approvalStatus) && (
              <button className="v-btn" onClick={submit} disabled={busy}>
                <Send size={14} /> {busy ? 'Submitting…' : 'Submit for review'}
              </button>
            )}
          </>
        }
      />
      {correctionOpen && <Card title={`Request a correction for ${hotel.hotelName}`} style={{ marginBottom: 16 }}>
        <CardBody>
          <form onSubmit={submitCorrection}>
            <Field label="What needs correction?" value={correctionMessage} onChange={setCorrectionMessage} rows={4} minLength={10} maxLength={3000} required placeholder="Describe the property information that needs review." />
            <div className="v-form-actions">
              <button type="button" className="v-btn secondary" onClick={() => setCorrectionOpen(false)}>Cancel</button>
              <button className="v-btn" disabled={busy}>{busy ? 'Sending…' : 'Send to support'}</button>
            </div>
          </form>
        </CardBody>
      </Card>}
      <div className="v-grid-two">
        <Card title="Listing overview">
          <CardBody>
            <Detail label="Review status" value={<Status value={hotel.approvalStatus || hotel.status} />} />
            <Detail label="Visibility" value={<Status value={hotel.isActive ? 'active' : 'paused'} />} />
            <Detail label="Property type" value={hotel.propertyType || '—'} />
            <Detail label="Star rating" value={`${hotel.starRating || '—'} stars`} />
            <Detail
              label="Address"
              value={[hotel.address?.line1, hotel.address?.locality, hotel.city, hotel.state, hotel.postalCode]
                .filter(Boolean)
                .join(', ') || '—'}
            />
            <Detail
              label="Check-in / out"
              value={`${hotel.checkInTime || '14:00'} / ${hotel.checkOutTime || '11:00'}`}
            />
            <Detail label="Description" value={hotel.description || 'No description provided.'} />
          </CardBody>
        </Card>
        <div style={{ display: 'grid', alignContent: 'start', gap: 16 }}>
          <Card title="Submission checklist">
            <CardBody>
              {checklist.map((item) => (
                <div key={item.label} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 12 }}>
                  <span>{item.label}</span>
                  <b style={{ color: item.ok ? '#1b7a3d' : '#c0392b' }}>{item.ok ? 'Ready' : 'Needed'}</b>
                </div>
              ))}
              <div style={{ marginTop: 12 }}>
                <Link className="v-btn" to={`/vendor/properties/${hotelId}/rooms`}>
                  <Building2 size={15} /> Manage rooms ({rooms.length})
                </Link>
              </div>
            </CardBody>
          </Card>
          {hotel.rejectionReason && (
            <Card title="Review feedback">
              <CardBody>
                <div className="v-alert error">{hotel.rejectionReason}</div>
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      <Card
        title={`Property gallery (${images.length} photos)`}
        style={{ marginTop: 16 }}
        action={
          canEditImages
            ? <label className="v-btn secondary small" style={{ cursor: 'pointer' }}>
              <ImagePlus size={14} /> {uploadPct ? `Uploading ${uploadPct}%` : 'Upload photos'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                style={{ display: 'none' }}
                onChange={uploadImages}
                disabled={busy}
              />
            </label>
            : <span className="text-sm text-slate-500">Photos are read-only after submission. Use “Request a correction” if something needs to change.</span>
        }
      >
        <CardBody>
          {images.length === 0 ? (
            <p style={{ margin: 0, color: '#728094', fontSize: 12 }}>
              Upload at least 3 high-quality JPEG, PNG, or WEBP photos (max 5MB each) before submitting for approval.
            </p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
              {images.map((img) => {
                const imgId = img._id || img.id;
                return (
                  <div key={imgId || img.url} style={{ border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
                    <img
                      src={resolveMediaUrl(img.url)}
                      alt={img.alt || hotel.hotelName}
                      style={{ width: '100%', height: 120, objectFit: 'cover' }}
                    />
                    {canEditImages && (
                      <select aria-label="Photo category" value={img.category || ''} onChange={(event) => setCategory(imgId, event.target.value)} style={{ margin: '8px 8px 0', width: 'calc(100% - 16px)', textTransform: 'capitalize' }}>
                        <option value="" disabled>Choose category</option>
                        {['exterior', 'rooms', 'bathroom', 'dining', 'amenities', 'lobby', 'surroundings', 'other'].map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    )}
                    <div style={{ padding: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      {img.isPrimary ? (
                        <span className="v-pill confirmed" style={{ fontSize: 10 }}>
                          <Star size={11} /> Primary
                        </span>
                      ) : canEditImages ? (
                        <button
                          type="button"
                          className="v-btn secondary small"
                          disabled={busy}
                          onClick={() => setPrimary(imgId)}
                        >
                          Set primary
                        </button>
                      ) : <span style={{ fontSize: 10, color: '#728094' }}>Photo</span>}
                      {canEditImages && <button
                          type="button"
                          className="v-btn danger small"
                          disabled={busy}
                          onClick={() => deleteImage(imgId)}
                          aria-label="Delete photo"
                        >
                          <Trash2 size={12} />
                        </button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardBody>
      </Card>
      {hotel.changeRequests?.length > 0 && <Card title="Change request status" style={{ marginTop: 16 }}>
        <CardBody>
          {hotel.changeRequests.map((request) => <div key={request._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, borderBottom: '1px solid #e8edf2', padding: '9px 0', fontSize: 12 }}>
            <div><b style={{ textTransform: 'capitalize' }}>{[request.entityType || 'property', request.operation || 'update'].join(' · ').replace(/_/g, ' ')}</b> · <Status value={request.status} />
              {request.rejectionReason && <span style={{ display: 'block', color: '#b42318', marginTop: 3 }}>Reason: {request.rejectionReason}</span>}
              <span style={{ display: 'block', color: '#758396', marginTop: 3 }}>{request.submittedAt ? new Date(request.submittedAt).toLocaleDateString('en-IN') : ''}</span>
            </div>
            {request.status === 'pending' && <button className="v-btn secondary small" onClick={() => withdrawRequest(request._id)} disabled={busy}>Withdraw</button>}
          </div>)}
        </CardBody>
      </Card>}
      {hotel.approvalHistory?.length > 0 && (
        <Card title="Approval history" style={{ marginTop: 16 }}>
          <CardBody>
            {hotel.approvalHistory.map((entry) => (
              <div key={entry._id || `${entry.status}-${entry.changedAt}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: '1px solid #e2e8f0', fontSize: 12 }}>
                <span><Status value={entry.status} /> {entry.reason ? `— ${entry.reason}` : ''}</span>
                <time dateTime={entry.changedAt}>{entry.changedAt ? new Date(entry.changedAt).toLocaleString('en-IN') : '—'}</time>
              </div>
            ))}
          </CardBody>
        </Card>
      )}
    </>
  );
}
