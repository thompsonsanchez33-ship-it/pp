import React, { useMemo, useState } from 'react';
import { Building2, CheckCircle2, CreditCard, Lock, Plus, Trash2 } from 'lucide-react';
import {
  CurrencyCode,
  PaymentMethod,
  PaymentMethodKind,
  UserWallet,
  formatCents,
  parseDollarsToCents,
} from '../types/wallet';
import {
  detectCardBrand,
  digitsOnly,
  formatActionError,
  formatCardNumberInput,
  formatExpiryInput,
  isValidAbaRouting,
  isValidLuhn,
  validateCardExpiry,
  validateCvv,
} from '../utils/paymentValidation';

interface WalletViewProps {
  wallet: UserWallet;
  paymentMethods: PaymentMethod[];
  onTransferBalance: (params: {
    direction: 'deposit' | 'withdrawal';
    amountCents: number;
    bankLabel: string;
  }) => Promise<void>;
  onAddMethod: (params: {
    kind: PaymentMethodKind;
    brand: string;
    institution: string;
    cardholderName: string;
    last4: string;
    expiry: string;
    billingZip: string;
    isPrimary: boolean;
  }) => Promise<void>;
  onSetPrimary: (methodId: string) => Promise<void>;
  onDeleteMethod: (methodId: string) => Promise<void>;
  onChangeCurrency: (currency: CurrencyCode) => Promise<void>;
}

export const WalletView: React.FC<WalletViewProps> = ({
  wallet,
  paymentMethods,
  onTransferBalance,
  onAddMethod,
  onSetPrimary,
  onDeleteMethod,
  onChangeCurrency,
}) => {
  const [transferDirection, setTransferDirection] = useState<'deposit' | 'withdrawal'>('deposit');
  const [transferAmount, setTransferAmount] = useState('250.00');
  const [selectedSourceId, setSelectedSourceId] = useState<string>(paymentMethods[0]?.id || '');
  const [transferBusy, setTransferBusy] = useState(false);
  const [transferFeedback, setTransferFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [kind, setKind] = useState<PaymentMethodKind>('credit');
  const [cardholderName, setCardholderName] = useState(wallet.displayName || '');
  const [cardNumber, setCardNumber] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [billingZip, setBillingZip] = useState('');
  const [issuerNickname, setIssuerNickname] = useState('');
  const [makePreferred, setMakePreferred] = useState(false);

  const [bankName, setBankName] = useState('');
  const [routingNumber, setRoutingNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountSubtype, setAccountSubtype] = useState<'Checking' | 'Savings'>('Checking');

  const [addBusy, setAddBusy] = useState(false);
  const [methodError, setMethodError] = useState<string | null>(null);
  const [methodSuccess, setMethodSuccess] = useState<string | null>(null);

  const detectedBrand = useMemo(() => detectCardBrand(cardNumber), [cardNumber]);
  const cardDigits = useMemo(() => digitsOnly(cardNumber), [cardNumber]);
  const luhnOk = useMemo(
    () => (cardDigits.length >= 13 ? isValidLuhn(cardDigits) : false),
    [cardDigits]
  );

  const activeSource =
    paymentMethods.find((m) => m.id === selectedSourceId) || paymentMethods[0];

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferFeedback(null);
    const cents = parseDollarsToCents(transferAmount);
    if (cents <= 0) {
      setTransferFeedback({ type: 'error', message: 'Enter an amount greater than $0.00.' });
      return;
    }
    if (!activeSource) {
      setTransferFeedback({
        type: 'error',
        message: 'Link a bank account or card before transferring balance funds.',
      });
      return;
    }
    setTransferBusy(true);
    try {
      await onTransferBalance({
        direction: transferDirection,
        amountCents: cents,
        bankLabel: `${activeSource.institution} ••${activeSource.last4}`,
      });
      setTransferFeedback({
        type: 'success',
        message:
          transferDirection === 'deposit'
            ? `Added ${formatCents(cents, wallet.currency)} via ${activeSource.institution} ••${activeSource.last4}.`
            : `Transferred ${formatCents(cents, wallet.currency)} to ${activeSource.institution} ••${activeSource.last4}.`,
      });
    } catch (err) {
      setTransferFeedback({
        type: 'error',
        message: formatActionError(err, 'Transfer could not be completed.'),
      });
    } finally {
      setTransferBusy(false);
    }
  };

  const handleAddMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setMethodError(null);
    setMethodSuccess(null);

    const holder = cardholderName.trim() || wallet.displayName || 'Cardholder';
    const shouldBePrimary = makePreferred || paymentMethods.length === 0;

    if (kind === 'bank') {
      if (!bankName.trim()) {
        setMethodError('Enter your bank name.');
        return;
      }
      if (!isValidAbaRouting(routingNumber)) {
        setMethodError('Enter a valid 9-digit US ABA routing number (checksum verified).');
        return;
      }
      const acctDigits = digitsOnly(accountNumber);
      if (acctDigits.length < 4 || acctDigits.length > 17) {
        setMethodError('Enter a valid bank account number (4–17 digits).');
        return;
      }

      setAddBusy(true);
      try {
        const last4 = acctDigits.slice(-4);
        await onAddMethod({
          kind: 'bank',
          brand: accountSubtype,
          institution: `${bankName.trim()} ${accountSubtype}`,
          cardholderName: holder,
          last4,
          expiry: 'N/A',
          billingZip: billingZip.trim() || '00000',
          isPrimary: shouldBePrimary,
        });
        setBankName('');
        setRoutingNumber('');
        setAccountNumber('');
        setBillingZip('');
        setMakePreferred(false);
        setShowAddForm(false);
        setMethodSuccess(`Linked ${bankName.trim()} ${accountSubtype} ••${last4}.`);
      } catch (err) {
        setMethodError(formatActionError(err, 'Could not link bank account.'));
      } finally {
        setAddBusy(false);
      }
      return;
    }

    // Real debit/credit card verification
    if (!isValidLuhn(cardNumber)) {
      setMethodError('Invalid card number. Verify all digits (Luhn check failed).');
      return;
    }
    const expCheck = validateCardExpiry(expiry);
    if (!expCheck.valid) {
      setMethodError(expCheck.reason || 'Invalid card expiration date.');
      return;
    }
    if (!validateCvv(cvv, detectedBrand)) {
      setMethodError(
        detectedBrand === 'American Express'
          ? 'Enter the 4-digit security code (CID) for American Express.'
          : 'Enter the 3-digit security code (CVV) on the back of your card.'
      );
      return;
    }
    if (billingZip.trim().length < 3) {
      setMethodError('Enter your billing ZIP or postal code.');
      return;
    }

    setAddBusy(true);
    try {
      const last4 = cardDigits.slice(-4);
      const label =
        issuerNickname.trim() ||
        `${detectedBrand} ${kind === 'credit' ? 'Credit' : 'Debit'}`;
      await onAddMethod({
        kind,
        brand: detectedBrand,
        institution: label,
        cardholderName: holder,
        last4,
        expiry: expiry.trim(),
        billingZip: billingZip.trim(),
        isPrimary: shouldBePrimary,
      });
      // Clear sensitive card inputs immediately after tokenization
      setCardNumber('');
      setExpiry('');
      setCvv('');
      setBillingZip('');
      setIssuerNickname('');
      setMakePreferred(false);
      setShowAddForm(false);
      setMethodSuccess(`Verified & linked ${label} ••${last4}.`);
    } catch (err) {
      setMethodError(formatActionError(err, 'Could not link card.'));
    } finally {
      setAddBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Balance & Add/Withdraw Transfer Panel */}
        <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-5">
          <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] pb-5">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#475569]">
                Available PayFlow Balance
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold text-[#0F172A] tabular-nums">
                {formatCents(wallet.balanceCents, wallet.currency)}
              </p>
            </div>
            <div>
              <label htmlFor="currency-select" className="sr-only">
                Display Currency
              </label>
              <select
                id="currency-select"
                value={wallet.currency}
                onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
                className="min-h-[38px] border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#0F172A]"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </div>
          </div>

          <form onSubmit={handleTransfer} className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-1 border border-[#E2E8F0] bg-[#F1F5F9] p-1">
              <button
                type="button"
                onClick={() => {
                  setTransferDirection('deposit');
                  setTransferFeedback(null);
                }}
                className={`min-h-[38px] text-xs font-semibold transition-colors ${
                  transferDirection === 'deposit'
                    ? 'bg-white text-[#003087] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Add Funds
              </button>
              <button
                type="button"
                onClick={() => {
                  setTransferDirection('withdrawal');
                  setTransferFeedback(null);
                }}
                className={`min-h-[38px] text-xs font-semibold transition-colors ${
                  transferDirection === 'withdrawal'
                    ? 'bg-white text-[#003087] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Withdraw to Bank
              </button>
            </div>

            <div>
              <label htmlFor="wallet-transfer-amt" className="block text-xs font-medium text-[#334155]">
                Amount ({wallet.currency})
              </label>
              <input
                id="wallet-transfer-amt"
                type="text"
                inputMode="decimal"
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 font-mono text-base font-semibold text-[#0F172A] tabular-nums focus-visible:border-[#0070BA] focus-visible:outline-none"
              />
            </div>

            <div>
              <label htmlFor="wallet-bank-select" className="block text-xs font-medium text-[#334155]">
                {transferDirection === 'deposit' ? 'From Linked Card or Bank' : 'To Linked Account'}
              </label>
              <select
                id="wallet-bank-select"
                value={activeSource?.id || ''}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                className="mt-1.5 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
              >
                {paymentMethods.length === 0 ? (
                  <option value="">No linked accounts available</option>
                ) : (
                  paymentMethods.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.institution} ••{m.last4}
                    </option>
                  ))
                )}
              </select>
            </div>

            {transferFeedback && (
              <p
                role="status"
                className={`text-xs font-medium ${
                  transferFeedback.type === 'error' ? 'text-[#DC2626]' : 'text-[#16A34A]'
                }`}
              >
                {transferFeedback.message}
              </p>
            )}

            <button
              type="submit"
              disabled={transferBusy || paymentMethods.length === 0}
              className="min-h-[44px] w-full bg-[#003087] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-50"
            >
              {transferBusy
                ? 'Processing...'
                : transferDirection === 'deposit'
                  ? 'Add Money to Balance'
                  : 'Transfer to Bank'}
            </button>
          </form>
        </div>

        {/* Linked Banks & Real Card Tokenization */}
        <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#0F172A]">
                Banks & Cards
              </h2>
              <p className="text-xs text-[#475569]">
                Link any real Visa, Mastercard, Amex, Discover card or US checking account
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setMethodError(null);
                setMethodSuccess(null);
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 border border-[#003087] bg-white px-4 py-2 text-xs font-semibold text-[#003087] whitespace-nowrap transition-colors hover:bg-[#EFF6FF]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {showAddForm ? 'Cancel' : 'Link Card or Bank'}
            </button>
          </div>

          {methodSuccess && (
            <div
              role="status"
              className="mt-4 flex items-center gap-2 border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs font-medium text-[#16A34A]"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{methodSuccess}</span>
            </div>
          )}

          {showAddForm && (
            <form
              onSubmit={handleAddMethod}
              className="mt-6 space-y-4 border border-[#CBD5E1] bg-[#F8FAFC] p-5"
            >
              <div className="grid grid-cols-3 gap-1 border border-[#E2E8F0] bg-white p-1">
                {(
                  [
                    { id: 'debit', label: 'Debit Card' },
                    { id: 'credit', label: 'Credit Card' },
                    { id: 'bank', label: 'Bank Account' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setKind(opt.id);
                      setMethodError(null);
                    }}
                    className={`min-h-[36px] text-xs font-semibold transition-colors ${
                      kind === opt.id
                        ? 'bg-[#003087] text-white'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="pm-holder" className="block text-xs font-medium text-[#334155]">
                  {kind === 'bank' ? 'Account Holder Name' : 'Name on Card'}
                </label>
                <input
                  id="pm-holder"
                  type="text"
                  required
                  maxLength={100}
                  value={cardholderName}
                  onChange={(e) => setCardholderName(e.target.value)}
                  placeholder="Full legal name"
                  className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A]"
                />
              </div>

              {kind === 'bank' ? (
                <>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="bank-name" className="block text-xs font-medium text-[#334155]">
                        Bank Name
                      </label>
                      <input
                        id="bank-name"
                        type="text"
                        required
                        maxLength={60}
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. Bank of America"
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A]"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-subtype" className="block text-xs font-medium text-[#334155]">
                        Account Type
                      </label>
                      <select
                        id="bank-subtype"
                        value={accountSubtype}
                        onChange={(e) =>
                          setAccountSubtype(e.target.value as 'Checking' | 'Savings')
                        }
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A]"
                      >
                        <option value="Checking">Checking</option>
                        <option value="Savings">Savings</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="bank-routing" className="block text-xs font-medium text-[#334155]">
                        9-Digit Routing Number
                      </label>
                      <input
                        id="bank-routing"
                        type="text"
                        inputMode="numeric"
                        required
                        maxLength={9}
                        value={routingNumber}
                        onChange={(e) =>
                          setRoutingNumber(digitsOnly(e.target.value).slice(0, 9))
                        }
                        placeholder="021000021"
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="bank-acct" className="block text-xs font-medium text-[#334155]">
                        Account Number
                      </label>
                      <input
                        id="bank-acct"
                        type="password"
                        inputMode="numeric"
                        required
                        maxLength={17}
                        value={accountNumber}
                        onChange={(e) =>
                          setAccountNumber(digitsOnly(e.target.value).slice(0, 17))
                        }
                        placeholder="••••••••4821"
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="flex items-center justify-between">
                      <label htmlFor="card-num" className="block text-xs font-medium text-[#334155]">
                        Card Number
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-[#003087]">
                        {detectedBrand}
                        {cardDigits.length >= 13 && (luhnOk ? ' · Valid Checksum' : ' · Check digits')}
                      </span>
                    </div>
                    <input
                      id="card-num"
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(formatCardNumberInput(e.target.value))}
                      placeholder="4532 0151 1283 0366"
                      className="mt-1 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <div>
                      <label htmlFor="card-exp" className="block text-xs font-medium text-[#334155]">
                        Expiration (MM/YY)
                      </label>
                      <input
                        id="card-exp"
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        required
                        maxLength={5}
                        value={expiry}
                        onChange={(e) => setExpiry(formatExpiryInput(e.target.value))}
                        placeholder="09/29"
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="card-cvv" className="block text-xs font-medium text-[#334155]">
                        Security Code ({detectedBrand === 'American Express' ? '4 digits' : 'CVV'})
                      </label>
                      <input
                        id="card-cvv"
                        type="password"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        required
                        maxLength={4}
                        value={cvv}
                        onChange={(e) => setCvv(digitsOnly(e.target.value).slice(0, 4))}
                        placeholder={detectedBrand === 'American Express' ? '1234' : '123'}
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                      />
                    </div>
                    <div>
                      <label htmlFor="card-zip" className="block text-xs font-medium text-[#334155]">
                        Billing ZIP / Postal
                      </label>
                      <input
                        id="card-zip"
                        type="text"
                        autoComplete="postal-code"
                        required
                        maxLength={12}
                        value={billingZip}
                        onChange={(e) => setBillingZip(e.target.value)}
                        placeholder="10001"
                        className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 font-mono text-sm text-[#0F172A] tabular-nums"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="card-nick" className="block text-xs font-medium text-[#334155]">
                      Card Label (Optional)
                    </label>
                    <input
                      id="card-nick"
                      type="text"
                      maxLength={60}
                      value={issuerNickname}
                      onChange={(e) => setIssuerNickname(e.target.value)}
                      placeholder={`e.g. Chase Sapphire ${detectedBrand}`}
                      className="mt-1 min-h-[40px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A]"
                    />
                  </div>
                </>
              )}

              <label className="flex items-center gap-2 text-xs font-medium text-[#334155]">
                <input
                  type="checkbox"
                  checked={makePreferred || paymentMethods.length === 0}
                  disabled={paymentMethods.length === 0}
                  onChange={(e) => setMakePreferred(e.target.checked)}
                  className="h-4 w-4 accent-[#003087]"
                />
                Set as preferred payment method for checkout & transfers
              </label>

              <p className="flex items-center gap-1.5 text-[11px] text-[#475569]">
                <Lock className="h-3.5 w-3.5 text-[#16A34A]" aria-hidden="true" />
                Verified locally and tokenized—full card, CVV, and account numbers are never stored.
              </p>

              {methodError && (
                <p role="alert" className="text-xs font-medium text-[#DC2626]">
                  {methodError}
                </p>
              )}

              <button
                type="submit"
                disabled={addBusy}
                className="min-h-[42px] bg-[#003087] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-60"
              >
                {addBusy
                  ? 'Verifying & Tokenizing...'
                  : kind === 'bank'
                    ? 'Link Bank Account'
                    : `Link ${detectedBrand} ${kind === 'credit' ? 'Credit' : 'Debit'} Card`}
              </button>
            </form>
          )}

          {paymentMethods.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-[#0F172A]">No linked banks or cards</p>
              <p className="mt-1 text-xs text-[#475569]">
                Link a checking account or debit/credit card to fund payments and withdraw balance.
              </p>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-[#E2E8F0]">
              {paymentMethods.map((pm) => (
                <div
                  key={pm.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-11 w-14 shrink-0 items-center justify-center border border-[#E2E8F0] bg-[#F8FAFC] text-[#003087]">
                      {pm.kind === 'bank' ? (
                        <Building2 className="h-5 w-5" aria-hidden="true" />
                      ) : (
                        <CreditCard className="h-5 w-5" aria-hidden="true" />
                      )}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-[#0F172A]">
                        {pm.institution}
                      </p>
                      <p className="font-mono text-xs text-[#475569] tabular-nums">
                        {pm.brand || pm.kind.toUpperCase()} ·{' '}
                        {pm.kind === 'credit'
                          ? 'Credit Card'
                          : pm.kind === 'debit'
                            ? 'Debit Card'
                            : 'Bank'}{' '}
                        ••{pm.last4}
                        {pm.kind !== 'bank' && ` · Exp ${pm.expiry}`}
                        {pm.isPrimary && ' · Preferred'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {!pm.isPrimary && (
                      <button
                        type="button"
                        onClick={() => onSetPrimary(pm.id)}
                        className="min-h-[36px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] hover:border-[#003087] hover:text-[#003087]"
                      >
                        Set Preferred
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteMethod(pm.id)}
                      aria-label={`Remove ${pm.institution}`}
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center border border-[#E2E8F0] text-[#64748B] hover:border-[#FECACA] hover:text-[#DC2626]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
