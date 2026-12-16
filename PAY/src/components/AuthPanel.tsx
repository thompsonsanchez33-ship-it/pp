import React, { useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import {
  requestPasswordReset,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from '../firebase';
import { CurrencyCode } from '../types/wallet';

interface AuthPanelProps {
  mode: 'signup' | 'signin';
  onModeChange: (mode: 'signup' | 'signin') => void;
  externalError?: string | null;
  onClearExternalError?: () => void;
}

function formatAuthError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Email/Password authentication is not enabled in Firebase Console yet. Enable it under Authentication -> Sign-in method, or use Continue with Google / Gmail below.';
  }
  if (raw.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Allow pop-ups for this site (or open the app in a full browser tab), or sign up/sign in with Email & Password above.';
  }
  if (raw.includes('auth/cancelled-popup-request')) {
    return 'Google sign-in popup was already open or superseded. Please try clicking again.';
  }
  if (raw.includes('auth/account-exists-with-different-credential')) {
    return 'An account with this email already exists using another sign-in method. Sign in with Email & Password or Google.';
  }
  if (raw.includes('auth/unauthorized-domain')) {
    return 'This hostname is not authorized in Firebase yet. Add it under Firebase Console -> Authentication -> Settings -> Authorized domains.';
  }
  if (raw.includes('auth/network-request-failed')) {
    return 'Network error contacting authentication servers. Check your connection and try again.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Switch to Sign In to access it.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Incorrect email or password. Please check your credentials and try again.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Password must be at least 6 characters long (8+ recommended).';
  }
  if (raw.includes('auth/invalid-email')) {
    return 'Enter a valid email address.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in window was closed before completing.';
  }
  return raw;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  mode,
  onModeChange,
  externalError,
  onClearExternalError,
}) => {
  const [fullName, setFullName] = useState('');
  const [handle, setHandle] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const savePendingPrefs = () => {
    try {
      localStorage.setItem(
        'payflow_pending_signup_prefs',
        JSON.stringify({
          displayName: fullName.trim() || undefined,
          handle: handle.trim() || undefined,
          currency,
        })
      );
    } catch {
      // ignore storage failure
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    onClearExternalError?.();

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg('Enter your full name to create your account.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Choose a password of at least 8 characters.');
        return;
      }
      setBusy(true);
      try {
        savePendingPrefs();
        await signUpWithEmail({
          email,
          password,
          displayName: fullName,
        });
      } catch (err) {
        setErrorMsg(formatAuthError(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAuth = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    onClearExternalError?.();
    setBusy(true);
    try {
      if (mode === 'signup' && (fullName.trim() || handle.trim() || currency !== 'USD')) {
        savePendingPrefs();
      }
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    if (!email.trim()) {
      setErrorMsg('Enter your email address above, then click Forgot Password.');
      return;
    }
    setBusy(true);
    try {
      await requestPasswordReset(email);
      setInfoMsg(`Password reset instructions sent to ${email.trim()}.`);
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="auth-panel" className="border border-[#E2E8F0] bg-white p-6 sm:p-8">
      {/* Mode Switch Tabs */}
      <div
        role="tablist"
        aria-label="Account authentication mode"
        className="grid grid-cols-2 gap-1 border border-[#E2E8F0] bg-[#F1F5F9] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signup'}
          onClick={() => {
            onModeChange('signup');
            setErrorMsg(null);
            setInfoMsg(null);
            onClearExternalError?.();
          }}
          className={`min-h-[40px] text-xs font-semibold transition-colors ${
            mode === 'signup'
              ? 'bg-white text-[#003087] shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Sign Up
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'signin'}
          onClick={() => {
            onModeChange('signin');
            setErrorMsg(null);
            setInfoMsg(null);
            onClearExternalError?.();
          }}
          className={`min-h-[40px] text-xs font-semibold transition-colors ${
            mode === 'signin'
              ? 'bg-white text-[#003087] shadow-xs'
              : 'text-[#475569] hover:text-[#0F172A]'
          }`}
        >
          Log In
        </button>
      </div>

      <div className="mt-6">
        <h2 className="font-display text-2xl font-bold text-[#0F172A]">
          {mode === 'signup' ? 'Create your PayFlow account' : 'Sign in to PayFlow'}
        </h2>
        <p className="mt-1 text-xs text-[#475569]">
          {mode === 'signup'
            ? 'Start with a $2,500.00 wallet balance, custom @handle, and linked demo accounts.'
            : 'Access your balance, linked cards, and live transfer ledger.'}
        </p>
      </div>

      {(errorMsg || externalError) && (
        <div
          role="alert"
          className="mt-4 border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#DC2626]"
        >
          {errorMsg || formatAuthError(externalError)}
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="mt-4 border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs leading-relaxed text-[#16A34A]"
        >
          {infoMsg}
        </div>
      )}

      <form onSubmit={handleEmailSubmit} className="mt-5 space-y-4">
        {mode === 'signup' && (
          <>
            <div>
              <label htmlFor="auth-name" className="block text-xs font-medium text-[#334155]">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                required
                maxLength={100}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Alex Rivera"
                className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="auth-handle" className="block text-xs font-medium text-[#334155]">
                  PayFlow @Handle (Optional)
                </label>
                <input
                  id="auth-handle"
                  type="text"
                  maxLength={32}
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder="@alexrivera"
                  className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 font-mono text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
                />
              </div>
              <div>
                <label htmlFor="auth-currency" className="block text-xs font-medium text-[#334155]">
                  Currency
                </label>
                <select
                  id="auth-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                  className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3 text-sm font-medium text-[#0F172A]"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </select>
              </div>
            </div>
          </>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-medium text-[#334155]">
            Email Address
          </label>
          <input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="auth-password" className="block text-xs font-medium text-[#334155]">
              Password
            </label>
            {mode === 'signin' && (
              <button
                type="button"
                onClick={handleForgotPassword}
                className="text-xs font-medium text-[#0070BA] hover:underline"
              >
                Forgot password?
              </button>
            )}
          </div>
          <div className="relative mt-1">
            <input
              id="auth-password"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Enter your password'}
              className="min-h-[42px] w-full border border-[#CBD5E1] bg-white py-2 pr-10 pl-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="min-h-[44px] w-full bg-[#003087] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-60"
        >
          {busy
            ? 'Please wait...'
            : mode === 'signup'
              ? 'Create Account'
              : 'Sign In with Email'}
        </button>
      </form>

      <div className="my-5 flex items-center gap-3">
        <div className="h-px flex-1 bg-[#E2E8F0]" />
        <span className="text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
          or
        </span>
        <div className="h-px flex-1 bg-[#E2E8F0]" />
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={handleGoogleAuth}
        className="flex min-h-[44px] w-full items-center justify-center gap-2.5 border border-[#CBD5E1] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#003087] hover:bg-[#F8FAFC] disabled:opacity-60"
      >
        <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.09.73-2.48 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.15 7.21 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.03 14.02A7.18 7.18 0 0 1 4.65 12c0-.7.13-1.38.38-2.02V6.84H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.16l4-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.04 2.85 1.03 6.84l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
          />
        </svg>
        {mode === 'signup' ? 'Sign Up with Google / Gmail' : 'Continue with Google / Gmail'}
      </button>

      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-[#64748B]">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
        Google / Gmail Sign-Up verifies your account instantly; email sign-ups send a verification link.
      </p>
    </div>
  );
};
