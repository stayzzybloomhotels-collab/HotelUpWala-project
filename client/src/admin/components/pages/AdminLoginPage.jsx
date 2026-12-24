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
        toast.success('If an admin account exists, the reset request was received. If an email doesn\'t arrive, delivery may be temporarily unavailable; try again later.');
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
    <main className="font-admin text-[13px] leading-normal text-admin-text tabular-nums antialiased [&_*]:box-border [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-admin-ink [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:rounded min-h-[100vh] grid place-items-center relative overflow-hidden py-9 px-5 bg-admin-surface [&_.brand-mark-image]:w-[38px] [&_.brand-mark-image]:h-[38px]">
      <div className="w-[690px] h-[690px] absolute -top-[390px] -right-[190px] border border-admin-brand-glow rounded-full shadow-[0_0_0_85px_#fa873608,_0_0_0_170px_#fa873605] pointer-events-none" />
      <section className="w-[min(420px,_100%)] relative z-[1] pt-8 px-8.5 pb-6 border border-admin-border rounded-xl bg-admin-white shadow-[0_10px_30px_rgb(16_24_40_/_8%)] [&_h1]:mt-0 [&_h1]:mx-0 [&_h1]:mb-1.5 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.3px] max-[640px]:pt-6.5 max-[640px]:px-5 max-[640px]:pb-5">
        <Link to="/" className="flex items-center gap-2.5 mb-6.5 text-admin-ink [&>span:last-child]:flex [&>span:last-child]:flex-col [&>span:last-child]:leading-[1.2] [&_b]:text-[15px] [&_b]:font-bold [&_small]:text-admin-accent [&_small]:text-[11.5px] [&_small]:font-semibold [&_small]:tracking-normal">
          <BrandMark className="w-8 h-8 flex-[0_0_32px] object-contain" alt="" />
          <span>
            <b>HotelUpWala</b>
            <small>ADMINISTRATION</small>
          </span>
        </Link>
        <div className="w-10 h-10 grid place-items-center mb-3.5 rounded-[10px] text-admin-ink bg-admin-neutral-bg">
          <ShieldCheck size={24} />
        </div>
        <span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >SECURE ACCESS</span>
        <h1>
          {mode === 'forgot'
            ? 'Recover admin access'
            : mode === 'reset'
              ? 'Reset admin password'
              : 'Welcome back'}
        </h1>
        <p className="mt-0 mx-0 mb-5 text-admin-muted text-[13px]">
          {mode === 'forgot'
            ? 'Enter your administrator email to receive password reset instructions.'
            : mode === 'reset'
              ? 'Enter the reset token and choose a strong new password.'
              : 'Sign in with your administrator account to continue.'}
        </p>
        <form className="flex flex-col gap-3.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1.5 [&_label]:text-admin-text [&_label]:text-[13px] [&_label]:font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_textarea]:w-full [&_textarea]:min-h-[38px] [&_textarea]:py-2 [&_textarea]:px-[11px] [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-md [&_textarea]:outline-none [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_textarea]:resize-y [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea:focus]:border-admin-ink [&_textarea:focus]:shadow-[0_0_0_3px_#142a431f] [&_input[type=checkbox]]:w-4 [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:min-h-4 [&_input[type=checkbox]]:flex-[0_0_16px] [&_input[type=checkbox]]:m-0 [&_input[type=checkbox]]:p-0 [&_input[type=checkbox]]:accent-admin-ink [&_[data-tw-admin-image-input]]:hidden [&_[data-tw-homepage-visibility-toggle]]:inline-flex [&_[data-tw-homepage-visibility-toggle]]:flex-row [&_[data-tw-homepage-visibility-toggle]]:items-center [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:min-h-[15px] [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:p-0 [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:border-0" onSubmit={submit}>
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
              <div className="relative [&_input]:pr-10.5 [&_button]:absolute [&_button]:top-px [&_button]:right-1 [&_button]:w-9 [&_button]:h-9 [&_button]:grid [&_button]:place-items-center [&_button]:border-0 [&_button]:text-admin-muted [&_button]:bg-transparent [&_button]:cursor-pointer">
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
          <button type="submit" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary wide" disabled={busy} data-tw-admin-button="" >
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
        <div className="mt-3.5 flex justify-between text-[13px]">
          {mode === 'login' ? (
            <Link to="/admin/forgot-password" className="inline-flex items-center gap-1.5 text-admin-ink text-[12.5px] font-medium hover:underline">
              Forgot password?
            </Link>
          ) : (
            <Link to="/admin/login" className="inline-flex items-center gap-1.5 text-admin-ink text-[12.5px] font-medium hover:underline">
              <ArrowLeft size={14} /> Back to sign in
            </Link>
          )}
        </div>
        <p className="flex items-center justify-center gap-1.5 mt-4.5 mx-0 mb-0 text-admin-muted text-xs">
          <ShieldCheck size={14} /> Protected administrator access
        </p>
      </section>
      <p className="mt-4.5 mx-0 mb-0 text-admin-subtle text-xs">HotelUpWala · Admin console</p>
    </main>
  );
}
