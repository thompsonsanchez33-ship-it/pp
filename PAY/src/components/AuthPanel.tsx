import React, { useState } from 'react';
import { Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { CurrencyCode } from '../types/wallet';
import {
  WorkspaceSnapshot,
  signInAccount,
  signUpAccount,
} from '../services/walletService';

interface AuthPanelProps {
  mode: 'signup' | 'signin';
  onModeChange: (mode: 'signup' | 'signin') => void;
  onAuthenticated: (snapshot: WorkspaceSnapshot) => void;
  externalError?: string | null;
  onClearExternalError?: () => void;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  mode,
  onModeChange,
  onAuthenticated,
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onClearExternalError?.();

    if (mode === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg('Enter your full name to create your account.');
        return;
      }
      if (!email.trim()) {
        setErrorMsg('Enter your Gmail, Googlemail, or other email address.');
        return;
      }
      if (password.length < 8) {
        setErrorMsg('Choose a password of at least 8 characters.');
        return;
      }
      setBusy(true);
      try {
        const snapshot = await signUpAccount({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          handle: handle.trim() || undefined,
          currency,
        });
        onAuthenticated(snapshot);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to create account.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setBusy(true);
    try {
      const snapshot = await signInAccount({
        email: email.trim(),
        password,
      });
      onAuthenticated(snapshot);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div id="auth-panel" className="border border-[#E2E8F0] bg-white p-6 sm:p-8">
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
            ? 'Sign up instantly with @gmail.com, @googlemail.com, or any email—starts with $2,500.00 balance.'
            : 'Access your balance, linked credit/debit cards, and live transfer ledger.'}
        </p>
      </div>

      {(errorMsg || externalError) && (
        <div
          role="alert"
          className="mt-4 border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs leading-relaxed text-[#DC2626]"
        >
          {errorMsg || externalError}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
            Email Address (Gmail, Googlemail, or any email)
          </label>
          <input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@gmail.com or name@googlemail.com"
            className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-medium text-[#334155]">
            Password
          </label>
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
              : 'Sign In'}
        </button>
      </form>

      <p className="mt-4 flex items-center gap-1.5 text-[11px] text-[#64748B]">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" aria-hidden="true" />
        Instant sign-up with scrypt-hashed passwords and signed session tokens—no external setup required.
      </p>
    </div>
  );
};
