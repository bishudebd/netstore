import React, { useState } from 'react';
import { ShieldCheck, ArrowLeft } from 'lucide-react';
import { IS_PRODUCTION_STORE, useStore } from '../context/StoreContext';
import { AppLink } from '../components/AppLink';

export const LoginPage: React.FC = () => {
  const {
    loginWithGoogle,
    loginWithEmail,
    enterDemoCustomerSession,
    enterDemoAdminSession,
    notify,
  } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await loginWithEmail(email.trim(), password);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to sign in. Check credentials.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="border border-[#0B132B]/12 bg-white p-8 dark:border-white/12 dark:bg-[#0E1833]">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Member Access
        </p>
        <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Sign in
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B] dark:text-[#B0BBD0]">
          Access your personal library, invoices, and private watermarked downloads.
        </p>

        <button
          type="button"
          onClick={loginWithGoogle}
          className="mt-6 flex w-full min-h-[44px] items-center justify-center border border-[#0B132B]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B132B] transition-colors hover:border-[#D4AF37] dark:border-white/25 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
        >
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-[#64748B]">
          <div className="h-px flex-1 bg-[#0B132B]/10 dark:bg-white/10" />
          <span>or email</span>
          <div className="h-px flex-1 bg-[#0B132B]/10 dark:bg-white/10" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
              Email address
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Password</label>
              <AppLink
                to={{ page: 'forgot-password' }}
                className="text-xs font-medium text-[#8C6D14] hover:underline dark:text-[#D4AF37]"
              >
                Forgot password?
              </AppLink>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#64748B] dark:text-[#B0BBD0]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#0B132B] dark:accent-[#D4AF37]"
            />
            <span>Remember me on this device</span>
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] bg-[#0B132B] px-4 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          New to NEToday Digital Store?{' '}
          <AppLink
            to={{ page: 'register' }}
            className="font-semibold text-[#0B132B] underline decoration-[#D4AF37] underline-offset-4 dark:text-[#D4AF37]"
          >
            Create account
          </AppLink>
        </p>

        {!IS_PRODUCTION_STORE && <div className="mt-6 border-t border-[#0B132B]/10 pt-5 space-y-2.5 dark:border-white/10">
          <p className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#059669] dark:text-emerald-400" />
            <span>Preview Accounts (Demo Mode Only)</span>
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={enterDemoCustomerSession}
              className="border border-[#0B132B]/15 bg-[#FAF9F6] px-3 py-2.5 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            >
              Demo Customer
            </button>
            <button
              type="button"
              onClick={enterDemoAdminSession}
              className="border border-[#0B132B]/15 bg-[#FAF9F6] px-3 py-2.5 text-xs font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/15 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            >
              Demo Admin
            </button>
          </div>
        </div>}
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const { registerWithEmail, loginWithGoogle, notify } = useStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      notify('Password must be at least 8 characters and include letters and numbers.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await registerWithEmail(name.trim(), email.trim(), password);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Registration failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="border border-[#0B132B]/12 bg-white p-8 dark:border-white/12 dark:bg-[#0E1833]">
        <p className="text-xs font-medium tracking-[0.12em] text-[#8C6D14] dark:text-[#D4AF37]">
          Reader Registration
        </p>
        <h1 className="font-editorial mt-1 text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Create account
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B] dark:text-[#B0BBD0]">
          Protect your purchased digital library across all your devices.
        </p>

        <button
          type="button"
          onClick={loginWithGoogle}
          className="mt-6 flex w-full min-h-[44px] items-center justify-center border border-[#0B132B]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#0B132B] hover:border-[#D4AF37] dark:border-white/25 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
        >
          Sign up with Google
        </button>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Full name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Email address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">
              Mobile number (optional)
            </label>
            <input
              type="tel"
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="+91 ..."
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
            <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              SMS OTP verification is not required and stays unverified until configured.
            </p>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[#0B132B] dark:text-[#E6DFCE]">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
            <p className="mt-1 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Minimum 8 characters with both letters and numbers.
            </p>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] bg-[#0B132B] px-4 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] disabled:opacity-60 dark:bg-[#D4AF37] dark:text-[#0B132B]"
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
          Already registered?{' '}
          <AppLink
            to={{ page: 'login' }}
            className="font-semibold text-[#0B132B] underline decoration-[#D4AF37] underline-offset-4 dark:text-[#D4AF37]"
          >
            Sign in
          </AppLink>
        </p>
      </div>
    </div>
  );
};

export const ForgotPasswordPage: React.FC = () => {
  const { resetPassword, notify } = useStore();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await resetPassword(email.trim());
      setSent(true);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to send reset email.', 'error');
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="border border-[#0B132B]/12 bg-white p-8 dark:border-white/12 dark:bg-[#0E1833]">
        <AppLink
          to={{ page: 'login' }}
          className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0B132B] dark:hover:text-[#D4AF37]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to Sign In</span>
        </AppLink>
        <h1 className="font-editorial text-3xl font-semibold text-[#0B132B] dark:text-[#FAF9F6]">
          Reset password
        </h1>
        <p className="mt-1.5 text-sm text-[#64748B] dark:text-[#B0BBD0]">
          Enter your account email to receive a secure password reset link.
        </p>
        {sent ? (
          <p className="mt-6 border border-[#059669]/30 bg-emerald-50 p-4 text-sm text-[#059669] dark:bg-emerald-950/50 dark:text-emerald-300">
            Reset link dispatched. Check your inbox and spam folder.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full border border-[#0B132B]/20 bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#0B132B] focus:border-[#D4AF37] focus:outline-none dark:border-white/20 dark:bg-[#0B132B] dark:text-[#FAF9F6]"
            />
            <button
              type="submit"
              className="w-full min-h-[46px] bg-[#0B132B] px-4 py-2.5 text-sm font-semibold text-[#FAF9F6] hover:bg-[#162440] dark:bg-[#D4AF37] dark:text-[#0B132B]"
            >
              Send Reset Link
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
