import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../../context/AuthContext.jsx';
import { authApi } from '../../../services/authService.js';
import { extractError } from '../../../utils/format.js';
import BrandMark from '../../../components/ui/BrandMark.jsx';

export default function AdminLoginPage({ mode = 'login' }) {
  const auth = useAuth('admin');
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [values, setValues] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    token: searchParams.get('token') || '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!auth.initialized && !auth.loading) auth.ensureSession();
  }, [auth]);

  if (mode === 'login' && auth.initialized && auth.isAuthenticated && auth.user?.role === 'admin') {
    return <Navigate to="/admin" replace />;
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      if (mode === 'forgot') {
        await authApi.forgotPassword('admin', { email: values.email.trim() });
        toast.success('If an admin account exists, reset instructions have been sent.');
        return;
      }
      if (mode === 'reset') {
        if (values.password !== values.confirmPassword) {
          throw new Error('Passwords do not match.');
        }
        await authApi.resetPassword('admin', { token: values.token.trim(), password: values.password });
        toast.success('Password updated. Sign in with your new password.');
        navigate('/admin/login', { replace: true });
        return;
      }
      const session = await auth.login({
        identifier: values.email.trim(),
        password: values.password,
      });
      if (session?.user?.role !== 'admin') {
        await auth.logout();
        throw new Error('This account does not have administrator access.');
      }
      toast.success('Welcome to the admin workspace');
      navigate(location.state?.from?.pathname || '/admin', { replace: true });
    } catch (error) {
      toast.error(extractError(error, 'Unable to complete request.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="admin-login">
      <div className="admin-login-decoration" />
      <section className="admin-login-card">
        <Link to="/" className="admin-login-brand">
          <BrandMark className="admin-brand-mark" alt="" />
          <span>
            <b>HotelUpWala</b>
            <small>ADMINISTRATION</small>
          </span>
        </Link>
        <div className="admin-login-icon">
          <ShieldCheck size={24} />
        </div>
        <span className="admin-eyebrow">SECURE ACCESS</span>
        <h1>
          {mode === 'forgot'
            ? 'Recover admin access'
            : mode === 'reset'
              ? 'Reset admin password'
              : 'Welcome back'}
        </h1>
        <p className="admin-login-lede">
          {mode === 'forgot'
            ? 'Enter your administrator email to receive password reset instructions.'
            : mode === 'reset'
              ? 'Enter the reset token and choose a strong new password.'
              : 'Sign in with your administrator account to continue.'}
        </p>
        <form className="admin-form" onSubmit={submit}>
          {mode !== 'reset' && (
            <label>
              Email address
              <input
                type="email"
                autoComplete="username"
                required
                value={values.email}
                onChange={(e) => setValues({ ...values, email: e.target.value })}
                placeholder="you@hotelupwala.com"
              />
            </label>
          )}
          {mode === 'reset' && (
            <label>
              Reset token
              <input
                required
                value={values.token}
                onChange={(e) => setValues({ ...values, token: e.target.value })}
                placeholder="Paste reset token"
              />
            </label>
          )}
          {mode !== 'forgot' && (
            <label>
              {mode === 'reset' ? 'New password' : 'Password'}
              <div className="admin-password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'reset' ? 'new-password' : 'current-password'}
                  required
                  value={values.password}
                  onChange={(e) => setValues({ ...values, password: e.target.value })}
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
          )}
          {mode === 'reset' && (
            <label>
              Confirm new password
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={values.confirmPassword}
                onChange={(e) => setValues({ ...values, confirmPassword: e.target.value })}
                placeholder="Repeat new password"
              />
            </label>
          )}
          <button type="submit" className="admin-button primary wide" disabled={busy}>
            {busy
              ? 'Please wait…'
              : mode === 'forgot'
                ? 'Send reset link'
                : mode === 'reset'
                  ? 'Reset password'
                  : 'Sign in securely'}
            {!busy && <ArrowRight size={17} />}
          </button>
        </form>
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
          {mode === 'login' ? (
            <Link to="/admin/forgot-password" className="admin-inline-link">
              Forgot password?
            </Link>
          ) : (
            <Link to="/admin/login" className="admin-inline-link">
              <ArrowLeft size={14} /> Back to sign in
            </Link>
          )}
        </div>
        <p className="admin-login-foot">
          <ShieldCheck size={14} /> Protected administrator access
        </p>
      </section>
      <p className="admin-login-copyright">HotelUpWala · Admin console</p>
    </main>
  );
}
