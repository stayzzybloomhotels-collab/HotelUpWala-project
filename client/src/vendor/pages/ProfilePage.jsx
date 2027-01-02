import { useState } from 'react';
import { ArrowRight, FileCheck2, ImagePlus, KeyRound, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext.jsx';
import { authApi } from '../../services/authService.js';
import { vendorService } from '../../services/vendorService.js';
import { KYC_DOC_TYPE_LABELS, REQUIRED_KYC_DOCS } from '../../utils/constants.js';
import { extractError, resolveMediaUrl } from '../../utils/format.js';
import { Card, CardBody, ErrorBox, Field, Loading, PageHeader, Status, Table, oneFrom, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

const docTypes = Object.keys(KYC_DOC_TYPE_LABELS);

export default function ProfilePage({ onboarding = false }) {
  const auth = useAuth('vendor');
  const state = useRemote(async () => {
    const [profile, kyc] = await Promise.all([vendorService.getProfile(), vendorService.kycStatus()]);
    return { profile, kyc };
  }, []);
  const [form, setForm] = useState(null);
  const [kycForm, setKycForm] = useState(null);
  const [bankChangeForm, setBankChangeForm] = useState({ accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '', upiId: '' });
  const [bankProof, setBankProof] = useState(null);
  const [docType, setDocType] = useState('pan_card');
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const result = state.data || {};
  const profile = oneFrom(result.profile) || {};
  const kyc = oneFrom(result.kyc) || {};
  const profileRequests = Array.isArray(profile.profileChangeRequests) ? profile.profileChangeRequests : [];
  const latestProfileRequest = profileRequests[profileRequests.length - 1];
  const documents = rowsFrom(kyc.documents);
  const bankChangeRequests = rowsFrom(kyc.bankChangeRequests);
  const latestBankChangeRequest = bankChangeRequests[bankChangeRequests.length - 1];
  const pendingBankChangeRequest = bankChangeRequests.find((request) => request.status === 'pending');
  const locked = !['not_submitted', 'rejected'].includes(kyc.kycStatus || 'not_submitted');

  if (!form && result.profile) {
    const address = profile.businessAddress || {};
    setForm({
      ownerName: profile.ownerName || '',
      businessMobile: profile.businessMobile || '',
      businessEmail: profile.businessEmail || '',
      about: profile.about || '',
      line1: address.line1 || '', line2: address.line2 || '', city: address.city || '',
      state: address.state || '', postalCode: address.postalCode || '',
    });
  }
  if (!kycForm && result.kyc) setKycForm({
    GSTIN: kyc.gstin || '',
    panName: profile.pan?.nameOnPan || '',
    bankName: profile.bank?.bankName || '',
    bankHolder: profile.bank?.accountHolderName || '',
    bankBranch: profile.bank?.branch || '',
    accountNumber: '', ifsc: '', upiId: profile.bank?.upiId || '', panNumber: '',
  });
  const setProfile = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));
  const setKyc = (key) => (value) => setKycForm((current) => ({ ...current, [key]: value }));

  const saveProfile = async (event) => {
    event.preventDefault(); setBusy('profile'); setError('');
    try {
      const updated = await vendorService.updateProfile({
        ownerName: form.ownerName.trim() || undefined,
        businessMobile: form.businessMobile.trim() || undefined,
        businessEmail: form.businessEmail.trim() || undefined,
        about: form.about.trim() || undefined,
        businessAddress: {
          line1: form.line1.trim() || undefined, line2: form.line2.trim() || undefined,
          city: form.city.trim() || undefined, state: form.state.trim() || undefined,
          postalCode: form.postalCode.trim() || undefined,
        },
      });
      auth.setVendor(updated);
      toast.success('Business profile saved.');
      state.reload();
    } catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };

  const saveKyc = async (event) => {
    event.preventDefault(); setBusy('kyc'); setError('');
    const payload = {};
    if (kycForm.GSTIN.trim()) payload.GSTIN = kycForm.GSTIN.trim().toUpperCase();
    if (kycForm.panNumber.trim() || kycForm.panName.trim()) {
      if (!kycForm.panNumber.trim() || !kycForm.panName.trim()) { setError('Enter both the PAN number and name on PAN.'); setBusy(''); return; }
      payload.pan = { nameOnPan: kycForm.panName.trim(), number: kycForm.panNumber.trim().toUpperCase() };
    }
    if (kycForm.accountNumber.trim() || kycForm.ifsc.trim() || kycForm.bankHolder.trim() || kycForm.bankName.trim()) {
      if (!kycForm.accountNumber.trim() || !kycForm.ifsc.trim() || !kycForm.bankHolder.trim() || !kycForm.bankName.trim()) {
        setError('Enter account holder, account number, IFSC and bank name to save bank details.'); setBusy(''); return;
      }
      payload.bank = {
        accountHolderName: kycForm.bankHolder.trim(), accountNumber: kycForm.accountNumber.trim(),
        ifsc: kycForm.ifsc.trim().toUpperCase(), bankName: kycForm.bankName.trim(),
        ...(kycForm.bankBranch.trim() ? { branch: kycForm.bankBranch.trim() } : {}),
        ...(kycForm.upiId.trim() ? { upiId: kycForm.upiId.trim() } : {}),
      };
    }
    try {
      if (!Object.keys(payload).length) throw new Error('Add at least one KYC detail before saving.');
      await vendorService.saveKycDetails(payload);
      setKycForm((current) => ({ ...current, accountNumber: '', ifsc: '', panNumber: '' }));
      toast.success('KYC details saved securely.');
      state.reload();
    } catch (requestError) { setError(requestError.message && !requestError.response ? requestError.message : extractError(requestError)); }
    finally { setBusy(''); }
  };

  const uploadDocument = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const type = event.target.dataset.type;
    setBusy(`upload-${type}`); setError('');
    try { await vendorService.uploadKycDocument(type, file); toast.success('KYC document uploaded.'); state.reload(); }
    catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); event.target.value = ''; }
  };
  const deleteDocument = async (document) => {
    if (!window.confirm(`Remove ${document.originalName || 'this document'}?`)) return;
    setBusy(`delete-${recordId(document)}`);
    try { await vendorService.deleteKycDocument(recordId(document)); toast.success('Document removed.'); state.reload(); }
    catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };
  const submitKyc = async () => {
    setBusy('submit'); setError('');
    try { await vendorService.submitKyc(); toast.success('Your verification request was submitted.'); state.reload(); }
    catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };

  const requestBankChange = async (event) => {
    event.preventDefault();
    if (!bankProof) { setError('Upload a bank proof document to submit this request.'); return; }
    setBusy('bank-change'); setError('');
    try {
      await vendorService.requestBankChange({
        ...bankChangeForm,
        ifsc: bankChangeForm.ifsc.trim().toUpperCase(),
      }, bankProof);
      setBankChangeForm({ accountHolderName: '', accountNumber: '', ifsc: '', bankName: '', branch: '', upiId: '' });
      setBankProof(null);
      toast.success('Bank account change submitted for verification. Payouts are paused until review.');
      state.reload();
    } catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };
  const withdrawBankChange = async () => {
    if (!pendingBankChangeRequest || !window.confirm('Withdraw this pending bank account change?')) return;
    setBusy('bank-withdraw'); setError('');
    try {
      await vendorService.withdrawBankChange(recordId(pendingBankChangeRequest));
      toast.success('Bank change request withdrawn.');
      state.reload();
    } catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };

  const uploadLogo = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy('logo'); setError('');
    try {
      await vendorService.uploadLogo(file);
      toast.success('Business logo updated.');
      state.reload();
    } catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); event.target.value = ''; }
  };

  const changePassword = async (event) => {
    event.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      toast.error('New passwords do not match.');
      return;
    }
    setBusy('pw'); setError('');
    try {
      await authApi.changePassword('vendor', { currentPassword: pwForm.currentPassword, newPassword: pwForm.newPassword });
      toast.success('Password updated.');
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (requestError) { setError(extractError(requestError)); }
    finally { setBusy(''); }
  };

  if (state.loading) return <><PageHeader title={onboarding ? 'Set up your partner account' : 'Business profile'} /><Loading message="Loading your business profile…" /></>;
  if (state.error) return <><PageHeader title="Business profile" /><ErrorBox message={state.error} onRetry={state.reload} /></>;

  return <>
    <PageHeader eyebrow={onboarding ? 'Partner onboarding' : 'Account settings'} title={onboarding ? 'Complete your setup.' : 'Business profile'}
      description={onboarding ? 'Add your business details and KYC documents to get your partner account ready.' : 'Manage the business details and verification information on your account.'}
      actions={onboarding && <Status value={kyc.kycStatus || 'not_submitted'} />} />
    {error && <div className="v-alert error" role="alert">{error}</div>}
    {kyc.rejectionReason && <div className="v-alert error"><b>Verification feedback:</b> {kyc.rejectionReason}</div>}
    {latestProfileRequest && <div className={`v-alert${latestProfileRequest.status === 'rejected' ? ' error' : ''}`}>
      Business identity change request: <Status value={latestProfileRequest.status} />.
      {latestProfileRequest.rejectionReason && <> Review feedback: {latestProfileRequest.rejectionReason}</>}
    </div>}
    <div style={{ display: 'grid', gap: 16 }}>
      <Card title="Business information"><CardBody>
        <p style={{ marginTop: 0, color: '#758396', fontSize: 11 }}>Logo and about text apply directly. Owner name, contact details and business address require admin approval after account approval.</p>
        <form onSubmit={saveProfile}>
          <div className="v-form-grid">
            <Field label="Business name" value={profile.businessName || ''} disabled hint="To request a business name correction, contact Help & Support." />
            <Field label="Account holder" value={form?.ownerName || ''} onChange={setProfile('ownerName')} placeholder="Owner or authorized contact" />
            <Field label="Business email" value={form?.businessEmail || ''} onChange={setProfile('businessEmail')} type="email" />
            <Field label="Business mobile" value={form?.businessMobile || ''} onChange={setProfile('businessMobile')} type="tel" />
            <Field label="About your business" value={form?.about || ''} onChange={setProfile('about')} rows={3} className="full" placeholder="Tell guests and our partner team about your business." />
            <Field label="Address line 1" value={form?.line1 || ''} onChange={setProfile('line1')} />
            <Field label="Address line 2" value={form?.line2 || ''} onChange={setProfile('line2')} />
            <Field label="City" value={form?.city || ''} onChange={setProfile('city')} />
            <Field label="State" value={form?.state || ''} onChange={setProfile('state')} />
            <Field label="PIN code" value={form?.postalCode || ''} onChange={setProfile('postalCode')} inputMode="numeric" />
          </div>
          <div className="v-form-actions">
            <label className="v-btn secondary" style={{ cursor: 'pointer' }}>
              <ImagePlus size={14} /> {busy === 'logo' ? 'Uploading…' : 'Upload business logo'}
              <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }} onChange={uploadLogo} disabled={Boolean(busy)} />
            </label>
            {profile.logo?.url && <img src={resolveMediaUrl(profile.logo.url)} alt="Business logo" style={{ width: 38, height: 38, objectFit: 'cover', borderRadius: 8 }} />}
            <button className="v-btn" disabled={busy === 'profile'}>{busy === 'profile' ? 'Saving…' : 'Save business profile'}</button>
          </div>
        </form>
      </CardBody></Card>
      <Card title="KYC and payout details" action={<Status value={kyc.kycStatus || 'not_submitted'} />}>
        <CardBody>
          <p style={{ marginTop: 0, color: '#758396', fontSize: 11 }}>Sensitive account numbers are never displayed after saving. Add a new value only when updating an existing record.</p>
          {locked && <div className="v-alert">KYC identity details are locked while your information is under review or verified. Verified partners can request a bank change with new proof below.</div>}
          <form onSubmit={saveKyc}>
            <div className="v-form-grid">
              <Field label="GSTIN (optional)" value={kycForm?.GSTIN || ''} onChange={setKyc('GSTIN')} disabled={locked} placeholder="15-character GSTIN" />
              <Field label="Name on PAN" value={kycForm?.panName || ''} onChange={setKyc('panName')} disabled={locked} />
              <Field label="PAN number" value={kycForm?.panNumber || ''} onChange={setKyc('panNumber')} disabled={locked} placeholder={kyc.hasPan ? 'Saved securely · enter to replace' : 'ABCDE1234F'} />
              <Field label="Account holder name" value={kycForm?.bankHolder || ''} onChange={setKyc('bankHolder')} disabled={locked} />
              <Field label="Bank account number" value={kycForm?.accountNumber || ''} onChange={setKyc('accountNumber')} disabled={locked} placeholder={kyc.hasBank ? 'Saved securely · enter to replace' : '9–18 digits'} />
              <Field label="IFSC" value={kycForm?.ifsc || ''} onChange={setKyc('ifsc')} disabled={locked} placeholder="ABCD0123456" />
              <Field label="Bank name" value={kycForm?.bankName || ''} onChange={setKyc('bankName')} disabled={locked} />
              <Field label="Branch (optional)" value={kycForm?.bankBranch || ''} onChange={setKyc('bankBranch')} disabled={locked} />
              <Field label="UPI ID (optional)" value={kycForm?.upiId || ''} onChange={setKyc('upiId')} disabled={locked} />
            </div>
            {kyc.hasBank && profile.bank?.accountNumberMasked && <p style={{ color: '#8491a0', fontSize: 10 }}>Saved account: {profile.bank.accountNumberMasked} · {profile.bank.bankName || 'Bank account'}</p>}
            <div className="v-form-actions"><button className="v-btn" disabled={busy === 'kyc' || locked}>{busy === 'kyc' ? 'Saving…' : 'Save KYC details'}</button></div>
          </form>
          {kyc.kycStatus === 'verified' && kyc.hasBank && <div style={{ marginTop: 18, borderTop: '1px solid #e8edf2', paddingTop: 16 }}>
            <h3 style={{ margin: '0 0 8px', color: '#20344b', fontSize: 13 }}>Request a bank account change</h3>
            <p style={{ marginTop: 0, color: '#758396', fontSize: 11 }}>Your current account stays active until an administrator verifies the new details and proof. Payouts pause while this request is pending.</p>
            {latestBankChangeRequest && <div className={`v-alert${latestBankChangeRequest.status === 'rejected' ? ' error' : ''}`}>
              Latest request: <Status value={latestBankChangeRequest.status} /> {latestBankChangeRequest.rejectionReason ? `· ${latestBankChangeRequest.rejectionReason}` : ''}
              {pendingBankChangeRequest && <button type="button" className="v-btn secondary small" style={{ marginLeft: 10 }} onClick={withdrawBankChange} disabled={Boolean(busy)}>Withdraw request</button>}
            </div>}
            {!pendingBankChangeRequest && <form onSubmit={requestBankChange}>
              <div className="v-form-grid">
                <Field label="New account holder" required value={bankChangeForm.accountHolderName} onChange={(value) => setBankChangeForm((current) => ({ ...current, accountHolderName: value }))} />
                <Field label="New account number" required value={bankChangeForm.accountNumber} onChange={(value) => setBankChangeForm((current) => ({ ...current, accountNumber: value }))} inputMode="numeric" />
                <Field label="New IFSC" required value={bankChangeForm.ifsc} onChange={(value) => setBankChangeForm((current) => ({ ...current, ifsc: value }))} />
                <Field label="Bank name" required value={bankChangeForm.bankName} onChange={(value) => setBankChangeForm((current) => ({ ...current, bankName: value }))} />
                <Field label="Branch (optional)" value={bankChangeForm.branch} onChange={(value) => setBankChangeForm((current) => ({ ...current, branch: value }))} />
                <Field label="UPI ID (optional)" value={bankChangeForm.upiId} onChange={(value) => setBankChangeForm((current) => ({ ...current, upiId: value }))} />
                <label className="v-field full">New bank proof (image or PDF)
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required onChange={(event) => setBankProof(event.target.files?.[0] || null)} />
                  <small>{bankProof?.name || 'Upload a cancelled cheque, bank statement or passbook proof.'}</small>
                </label>
              </div>
              <div className="v-form-actions"><button className="v-btn" disabled={busy === 'bank-change'}>{busy === 'bank-change' ? 'Submitting…' : 'Submit bank change for review'}</button></div>
            </form>}
          </div>}
        </CardBody>
      </Card>
      <Card title="Verification documents">
        <CardBody>
          <p style={{ marginTop: 0, color: '#758396', fontSize: 11 }}>Upload a clear image or PDF. Documents are stored securely and only visible to authorized reviewers.</p>
          <Table columns={[
            { key: 'type', label: 'Document type', render: (document) => KYC_DOC_TYPE_LABELS[document.type] || document.type },
            { key: 'originalName', label: 'File', render: (document) => document.originalName || 'Uploaded document' },
            { key: 'status', label: 'Review status', render: (document) => <Status value={document.status || 'submitted'} /> },
            { key: 'action', label: '', render: (document) => !locked && <button className="v-btn danger small" onClick={() => deleteDocument(document)} disabled={busy === `delete-${recordId(document)}`}>Remove</button> },
          ]} rows={documents} empty={{ icon: FileCheck2, title: 'No documents uploaded', description: 'Upload your PAN, address proof and cancelled cheque to complete verification.' }} />
          {!locked && <div className="v-form-grid" style={{ marginTop: 17 }}>
            <Field label="Document type" value={docType} onChange={setDocType} options={docTypes.map((type) => ({ value: type, label: KYC_DOC_TYPE_LABELS[type] }))} />
            <label className="v-field">Choose file
              <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" data-type={docType} onChange={uploadDocument} disabled={Boolean(busy)} />
              <small>PDF or image. Required documents: {REQUIRED_KYC_DOCS.map((type) => KYC_DOC_TYPE_LABELS[type]).join(', ')}.</small>
            </label>
          </div>}
          {!locked && <div className="v-form-actions">
            <button type="button" className="v-btn" onClick={submitKyc} disabled={Boolean(busy)}><Upload size={14} /> {busy === 'submit' ? 'Submitting…' : 'Submit KYC for review'}</button>
          </div>}
          {kyc.kycRemarks && <div className="v-alert" style={{ marginTop: 14 }}>{kyc.kycRemarks}</div>}
        </CardBody>
      </Card>
      {onboarding && <Card title="Next step"><CardBody><div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 15 }}><div><b style={{ color: '#20344b', fontSize: 12 }}>You can add your first property any time.</b><p style={{ margin: '4px 0 0', color: '#8390a0', fontSize: 10.5 }}>Your listing can be submitted after your partner account is approved.</p></div><Link className="v-btn secondary" to="/vendor/properties/new">Go to properties <ArrowRight size={14} /></Link></div></CardBody></Card>}
      <Card title="Security &amp; password">
        <CardBody>
          <form onSubmit={changePassword}>
            <div className="v-form-grid">
              <Field label="Current password" type="password" value={pwForm.currentPassword} onChange={(val) => setPwForm((p) => ({ ...p, currentPassword: val }))} required />
              <Field label="New password (min 8 chars)" type="password" value={pwForm.newPassword} onChange={(val) => setPwForm((p) => ({ ...p, newPassword: val }))} required />
              <Field label="Confirm new password" type="password" value={pwForm.confirmPassword} onChange={(val) => setPwForm((p) => ({ ...p, confirmPassword: val }))} required />
            </div>
            <div className="v-form-actions">
              <button className="v-btn navy" disabled={busy === 'pw'}><KeyRound size={14} /> {busy === 'pw' ? 'Updating…' : 'Update password'}</button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  </>;
}

