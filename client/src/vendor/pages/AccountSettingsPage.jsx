import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { authApi } from '../../services/authService.js';
import { extractError } from '../../utils/format.js';
import { Card, CardBody, Field, PageHeader } from '../components/shared.jsx';

export default function AccountSettingsPage() {
  const [form, setForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.newPassword !== form.confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      await authApi.changePassword('vendor', {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      toast.success('Password updated.');
      setForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (requestError) {
      setError(extractError(requestError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Account Settings"
        description="Manage the security settings for your partner account."
      />
      <Card title="Change password">
        <CardBody>
          {error && <div className="v-alert error" role="alert">{error}</div>}
          <form onSubmit={submit}>
            <div className="v-form-grid">
              <Field
                label="Current password"
                type="password"
                value={form.currentPassword}
                onChange={set('currentPassword')}
                required
              />
              <Field
                label="New password"
                type="password"
                value={form.newPassword}
                onChange={set('newPassword')}
                minLength={8}
                required
              />
              <Field
                label="Confirm new password"
                type="password"
                value={form.confirmPassword}
                onChange={set('confirmPassword')}
                minLength={8}
                required
              />
            </div>
            <div className="v-form-actions">
              <button className="v-btn navy" disabled={busy}>
                <KeyRound size={14} />
                {busy ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>
        </CardBody>
      </Card>
    </>
  );
}
