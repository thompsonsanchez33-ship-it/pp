import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Copy, UserCheck } from 'lucide-react';
import {
  PaymentMethod,
  PeerTransferRecord,
  PublicHandleRecord,
  QUICK_CONTACTS,
  QuickContact,
  UserWallet,
  formatCents,
  formatTimestamp,
  parseDollarsToCents,
} from '../types/wallet';
import { formatActionError } from '../utils/paymentValidation';

interface SendRequestViewProps {
  wallet: UserWallet;
  paymentMethods: PaymentMethod[];
  incomingTransfers: PeerTransferRecord[];
  mode: 'send' | 'request' | 'receive';
  onModeChange: (mode: 'send' | 'request' | 'receive') => void;
  prefilledContact: QuickContact | null;
  prefilledPayLink: { handle: string; amount: string } | null;
  onClearPrefill: () => void;
  onLookupRecipient: (identifier: string) => Promise<PublicHandleRecord | null>;
  onSendMoney: (params: {
    counterpartyName: string;
    counterpartyHandle: string;
    amountCents: number;
    category: 'friends_family' | 'goods_services';
    note: string;
    fundingSource: string;
    payFromBalance: boolean;
  }) => Promise<{ txId: string; deliveredToMember: boolean }>;
  onRequestMoney: (params: {
    counterpartyName: string;
    counterpartyHandle: string;
    amountCents: number;
    note: string;
  }) => Promise<{ reqId: string; sentToMember: boolean }>;
  onClaimTransfer: (transfer: PeerTransferRecord) => Promise<void>;
  onDeclineTransfer: (transferId: string) => Promise<void>;
  onGoToWallet: () => void;
}

export const SendRequestView: React.FC<SendRequestViewProps> = ({
  wallet,
  paymentMethods,
  incomingTransfers,
  mode,
  onModeChange,
  prefilledContact,
  prefilledPayLink,
  onClearPrefill,
  onLookupRecipient,
  onSendMoney,
  onRequestMoney,
  onClaimTransfer,
  onDeclineTransfer,
  onGoToWallet,
}) => {
  const [recipientName, setRecipientName] = useState(prefilledContact?.name || '');
  const [recipientHandle, setRecipientHandle] = useState(
    prefilledContact?.handle || prefilledPayLink?.handle || ''
  );
  const [amountInput, setAmountInput] = useState(prefilledPayLink?.amount || '45.00');
  const [category, setCategory] = useState<'friends_family' | 'goods_services'>('friends_family');
  const [fundingId, setFundingId] = useState<string>('balance');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [matchedMember, setMatchedMember] = useState<PublicHandleRecord | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [claimBusyId, setClaimBusyId] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    id: string;
    mode: 'send' | 'request';
    recipient: string;
    amountCents: number;
    fundingSource: string;
    deliveredToMember: boolean;
  } | null>(null);

  const recipientNameRef = useRef(recipientName);
  recipientNameRef.current = recipientName;

  useEffect(() => {
    if (prefilledContact) {
      setRecipientName(prefilledContact.name);
      setRecipientHandle(prefilledContact.handle);
    }
  }, [prefilledContact]);

  useEffect(() => {
    if (prefilledPayLink) {
      setRecipientHandle(prefilledPayLink.handle);
      if (prefilledPayLink.amount) setAmountInput(prefilledPayLink.amount);
    }
  }, [prefilledPayLink]);

  useEffect(() => {
    const trimmed = recipientHandle.trim();
    if (trimmed.length < 3 || mode === 'receive') {
      setMatchedMember(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const hit = await onLookupRecipient(trimmed);
        setMatchedMember(hit);
        if (hit && !recipientNameRef.current.trim()) {
          setRecipientName(hit.displayName);
        }
      } catch {
        setMatchedMember(null);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [recipientHandle, mode, onLookupRecipient]);

  const amountCents = useMemo(() => parseDollarsToCents(amountInput), [amountInput]);
  const feeCents = useMemo(() => {
    if (mode !== 'send' || category === 'friends_family' || amountCents <= 0) return 0;
    return Math.round(amountCents * 0.0299) + 30;
  }, [mode, category, amountCents]);

  const totalCents = amountCents + feeCents;
  const selectedMethod = paymentMethods.find((m) => m.id === fundingId);
  const fundingLabel =
    fundingId === 'balance'
      ? 'PayFlow Balance'
      : selectedMethod
        ? `${selectedMethod.institution} ••${selectedMethod.last4}`
        : 'PayFlow Balance';

  const applyQuickContact = (contact: QuickContact) => {
    setRecipientName(contact.name);
    setRecipientHandle(contact.handle);
    setReceipt(null);
    setErrorMsg(null);
  };

  const handleCopyPayLink = async () => {
    const url = `${window.location.origin}/?pay=${encodeURIComponent(wallet.handle)}&amount=${encodeURIComponent(amountInput || '25.00')}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleClaim = async (transfer: PeerTransferRecord) => {
    setErrorMsg(null);
    setClaimSuccess(null);
    setClaimBusyId(transfer.id);
    try {
      await onClaimTransfer(transfer);
      setClaimSuccess(
        `Added ${formatCents(transfer.amountCents, wallet.currency)} from ${transfer.senderName} to your balance.`
      );
    } catch (err) {
      setErrorMsg(formatActionError(err, 'Unable to claim transfer.'));
    } finally {
      setClaimBusyId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setClaimSuccess(null);

    const cleanName =
      matchedMember?.displayName ||
      recipientName.trim() ||
      recipientHandle.trim().split('@')[0] ||
      '';
    const cleanHandle = recipientHandle.trim();

    if (!cleanHandle) {
      setErrorMsg('Enter a recipient email address, @handle, or paypal.me link.');
      return;
    }
    if (amountCents <= 0) {
      setErrorMsg('Enter a transfer amount greater than $0.00.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'send') {
        const res = await onSendMoney({
          counterpartyName: cleanName,
          counterpartyHandle: cleanHandle,
          amountCents,
          category,
          note,
          fundingSource: fundingLabel,
          payFromBalance: fundingId === 'balance',
        });
        setReceipt({
          id: res.txId,
          mode: 'send',
          recipient: cleanName,
          amountCents: totalCents,
          fundingSource: fundingLabel,
          deliveredToMember: res.deliveredToMember,
        });
      } else if (mode === 'request') {
        const res = await onRequestMoney({
          counterpartyName: cleanName,
          counterpartyHandle: cleanHandle,
          amountCents,
          note,
        });
        setReceipt({
          id: res.reqId,
          mode: 'request',
          recipient: cleanName,
          amountCents,
          fundingSource: 'PayFlow Balance',
          deliveredToMember: res.sentToMember,
        });
      }
      setNote('');
      onClearPrefill();
    } catch (err) {
      setErrorMsg(formatActionError(err, 'Transaction failed.'));
    } finally {
      setSubmitting(false);
    }
  };

  const incomingPayments = incomingTransfers.filter((t) => t.kind === 'payment');

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E2E8F0] bg-white p-4 sm:px-6">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F172A]">
            {mode === 'send'
              ? 'Send Money'
              : mode === 'request'
                ? 'Request Payment'
                : 'Receive Money'}
          </h1>
          <p className="text-xs text-[#475569]">
            {mode === 'send'
              ? 'Send directly to any PayFlow @handle, email, or merchant'
              : mode === 'request'
                ? 'Send a direct payment request tracked in your Requests queue'
                : 'Share your payment link or accept incoming transfers into your balance'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Transfer mode"
          className="flex items-center gap-1 border border-[#E2E8F0] bg-[#F1F5F9] p-1"
        >
          {(
            [
              { id: 'send', label: 'Send' },
              { id: 'request', label: 'Request' },
              { id: 'receive', label: `Receive (${incomingPayments.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              onClick={() => {
                onModeChange(tab.id);
                setReceipt(null);
                setErrorMsg(null);
              }}
              className={`min-h-[38px] px-4 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                mode === tab.id
                  ? 'bg-white text-[#003087] shadow-xs'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {receipt && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-4 border border-[#BBF7D0] bg-[#F0FDF4] p-5"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-[#0F172A]">
                {receipt.mode === 'send'
                  ? `Sent ${formatCents(receipt.amountCents, wallet.currency)} to ${receipt.recipient}`
                  : `Requested ${formatCents(receipt.amountCents, wallet.currency)} from ${receipt.recipient}`}
              </p>
              <p className="mt-0.5 font-mono text-xs text-[#475569] tabular-nums">
                Reference {receipt.id} ·{' '}
                {receipt.mode === 'send' ? `Paid via ${receipt.fundingSource} · ` : ''}
                {receipt.deliveredToMember
                  ? 'Delivered instantly to recipient account'
                  : 'Recorded in your verified ledger'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReceipt(null)}
            className="text-xs font-medium text-[#003087] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {claimSuccess && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-4 border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm font-medium text-[#16A34A]"
        >
          <span>{claimSuccess}</span>
          <button
            type="button"
            onClick={() => setClaimSuccess(null)}
            className="text-xs font-medium text-[#003087] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]"
        >
          {errorMsg}
        </div>
      )}

      {mode === 'receive' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
                Your PayFlow Address
              </p>
              <p className="mt-2 font-mono text-2xl font-bold text-[#003087]">
                {wallet.handle}
              </p>
              <p className="mt-1 text-xs text-[#475569]">{wallet.email}</p>
            </div>

            <div className="border-t border-[#E2E8F0] pt-5">
              <label htmlFor="receive-link-amt" className="block text-xs font-medium text-[#334155]">
                Pre-fill Amount for Payment Link ({wallet.currency})
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="receive-link-amt"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="min-h-[42px] flex-1 border border-[#CBD5E1] bg-white px-3 font-mono text-sm font-semibold text-[#0F172A] tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleCopyPayLink}
                  className="inline-flex min-h-[42px] items-center gap-2 bg-[#003087] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap hover:bg-[#0070BA]"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  {copiedLink ? 'Link Copied' : 'Copy Pay Link'}
                </button>
              </div>
              <p className="mt-2 text-xs text-[#64748B]">
                Anyone signed into PayFlow can send money directly to your email or {wallet.handle}, or open your copied link to pre-fill a transfer.
              </p>
            </div>

            <div className="border-t border-[#E2E8F0] pt-5">
              <p className="text-xs font-medium text-[#0F172A]">Need to add funds or request a payment?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onGoToWallet}
                  className="min-h-[40px] border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#003087] hover:border-[#003087]"
                >
                  Deposit from Card or Bank
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('request')}
                  className="min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0070BA]"
                >
                  Send Payment Request
                </button>
              </div>
            </div>
          </div>

          <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-6">
            <h2 className="border-b border-[#E2E8F0] pb-3.5 font-display text-lg font-bold text-[#0F172A]">
              Incoming Transfers Waiting to Claim
            </h2>
            {incomingPayments.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-[#0F172A]">No unclaimed incoming transfers</p>
                <p className="mt-1 text-xs text-[#475569]">
                  When another PayFlow member sends money to {wallet.email} or {wallet.handle}, it appears here immediately to accept into your balance.
                </p>
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[#E2E8F0]">
                {incomingPayments.map((tr) => (
                  <div key={tr.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-[#0F172A]">{tr.senderName}</p>
                      <span className="font-mono text-base font-bold text-[#16A34A] tabular-nums">
                        +{formatCents(tr.amountCents, wallet.currency)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      {tr.senderHandle} · {formatTimestamp(tr.createdAt)} · {tr.note || 'PayFlow transfer'}
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        disabled={claimBusyId === tr.id}
                        onClick={() => handleClaim(tr)}
                        className="min-h-[38px] flex-1 bg-[#16A34A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#15803D] disabled:opacity-60"
                      >
                        {claimBusyId === tr.id ? 'Depositing...' : 'Accept & Add to Balance'}
                      </button>
                      <button
                        type="button"
                        disabled={claimBusyId === tr.id}
                        onClick={() => onDeclineTransfer(tr.id)}
                        className="min-h-[38px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
                      >
                        Decline
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Send / Request Form */}
          <form
            onSubmit={handleSubmit}
            className="space-y-5 border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-8"
          >
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#475569]">
                Quick Contacts
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {QUICK_CONTACTS.map((c) => {
                  const selected = recipientHandle === c.handle;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => applyQuickContact(c)}
                      className={`min-h-[36px] border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
                        selected
                          ? 'border-[#003087] bg-[#EFF6FF] text-[#003087]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#94A3B8]'
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="recipient-name" className="block text-xs font-medium text-[#334155]">
                  Recipient Name
                </label>
                <input
                  id="recipient-name"
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="e.g. Elena Rostova"
                  maxLength={100}
                  className="mt-1.5 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
                />
              </div>

              <div>
                <label htmlFor="recipient-handle" className="block text-xs font-medium text-[#334155]">
                  Email, @Handle, or PayPal.Me Link
                </label>
                <input
                  id="recipient-handle"
                  type="text"
                  required
                  value={recipientHandle}
                  onChange={(e) => setRecipientHandle(e.target.value)}
                  placeholder="name@domain.com, @handle, or paypal.me/name"
                  maxLength={120}
                  className="mt-1.5 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
                />
                {matchedMember && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[#16A34A]">
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    Registered member ({matchedMember.displayName}) · Instant delivery
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="transfer-amount" className="block text-xs font-medium text-[#334155]">
                  Amount ({wallet.currency})
                </label>
                <input
                  id="transfer-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0.00"
                  className="mt-1.5 min-h-[46px] w-full border border-[#CBD5E1] bg-white px-3.5 font-mono text-lg font-semibold text-[#0F172A] tabular-nums focus-visible:border-[#0070BA] focus-visible:outline-none"
                />
              </div>

              {mode === 'send' && (
                <div>
                  <label htmlFor="funding-source" className="block text-xs font-medium text-[#334155]">
                    Pay With
                  </label>
                  <select
                    id="funding-source"
                    value={fundingId}
                    onChange={(e) => setFundingId(e.target.value)}
                    className="mt-1.5 min-h-[46px] w-full border border-[#CBD5E1] bg-white px-3 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
                  >
                    <option value="balance">
                      PayFlow Balance ({formatCents(wallet.balanceCents, wallet.currency)})
                    </option>
                    {paymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.institution} ••{pm.last4}
                        {pm.isPrimary ? ' (Preferred)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {mode === 'send' && fundingId === 'balance' && totalCents > wallet.balanceCents && (
              <div className="flex flex-wrap items-center justify-between gap-3 border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
                <span>
                  This transfer exceeds your available balance ({formatCents(wallet.balanceCents, wallet.currency)}).
                </span>
                <div className="flex items-center gap-2">
                  {paymentMethods.length > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setFundingId(
                          (paymentMethods.find((m) => m.isPrimary) || paymentMethods[0]).id
                        )
                      }
                      className="bg-[#003087] px-3 py-1.5 font-semibold text-white hover:bg-[#0070BA]"
                    >
                      Pay with Linked Card/Bank
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onGoToWallet}
                    className="border border-[#D97706] bg-white px-3 py-1.5 font-semibold text-[#92400E]"
                  >
                    Link Card / Add Funds
                  </button>
                </div>
              </div>
            )}

            {mode === 'send' && (
              <div>
                <p className="text-xs font-medium text-[#334155]">Payment Type</p>
                <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setCategory('friends_family')}
                    className={`border p-3.5 text-left transition-colors ${
                      category === 'friends_family'
                        ? 'border-[#003087] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#0F172A]">Friends & Family</p>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      $0.00 fee when funded via balance or bank
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCategory('goods_services')}
                    className={`border p-3.5 text-left transition-colors ${
                      category === 'goods_services'
                        ? 'border-[#003087] bg-[#EFF6FF]/60'
                        : 'border-[#E2E8F0] bg-white hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#0F172A]">Goods & Services</p>
                    <p className="mt-0.5 text-xs text-[#475569]">
                      Includes Buyer Protection (2.99% + $0.30)
                    </p>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="transfer-note" className="block text-xs font-medium text-[#334155]">
                Note (Optional)
              </label>
              <input
                id="transfer-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={240}
                placeholder="What is this payment for?"
                className="mt-1.5 min-h-[42px] w-full border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] w-full bg-[#003087] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-60"
            >
              {submitting
                ? 'Processing...'
                : mode === 'send'
                  ? `Send ${formatCents(totalCents, wallet.currency)} Now`
                  : `Request ${formatCents(amountCents, wallet.currency)}`}
            </button>
          </form>

          <aside className="border border-[#E2E8F0] bg-white p-6 lg:col-span-4">
            <h2 className="border-b border-[#E2E8F0] pb-3.5 font-display text-base font-semibold text-[#0F172A]">
              Transfer Summary
            </h2>
            <dl className="mt-4 divide-y divide-[#E2E8F0] text-sm">
              <div className="flex justify-between py-3">
                <dt className="text-[#475569]">Recipient</dt>
                <dd className="max-w-[160px] truncate font-medium text-[#0F172A]">
                  {matchedMember?.displayName || recipientName || recipientHandle || '—'}
                </dd>
              </div>
              <div className="flex justify-between py-3">
                <dt className="text-[#475569]">Transfer Amount</dt>
                <dd className="font-mono font-medium text-[#0F172A] tabular-nums">
                  {formatCents(amountCents, wallet.currency)}
                </dd>
              </div>
              {mode === 'send' && (
                <>
                  <div className="flex justify-between py-3">
                    <dt className="text-[#475569]">Protection Fee</dt>
                    <dd className="font-mono text-[#0F172A] tabular-nums">
                      {formatCents(feeCents, wallet.currency)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-3">
                    <dt className="text-[#475569]">Funding Source</dt>
                    <dd className="max-w-[160px] truncate text-xs font-medium text-[#0F172A]">
                      {fundingLabel}
                    </dd>
                  </div>
                </>
              )}
              <div className="flex justify-between pt-4 font-semibold text-[#0F172A]">
                <dt>{mode === 'send' ? 'Total Debit' : 'Requested Total'}</dt>
                <dd className="font-mono text-base tabular-nums">
                  {formatCents(mode === 'send' ? totalCents : amountCents, wallet.currency)}
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      )}
    </div>
  );
};
