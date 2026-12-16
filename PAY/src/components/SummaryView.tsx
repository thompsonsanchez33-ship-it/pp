import React, { useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CreditCard,
  Send,
  Wallet,
} from 'lucide-react';
import {
  MoneyRequestRecord,
  PaymentMethod,
  PeerTransferRecord,
  QUICK_CONTACTS,
  QuickContact,
  TransactionRecord,
  UserWallet,
  formatCents,
  formatTimestamp,
} from '../types/wallet';
import { formatActionError } from '../utils/paymentValidation';

interface SummaryViewProps {
  wallet: UserWallet;
  paymentMethods: PaymentMethod[];
  transactions: TransactionRecord[];
  requests: MoneyRequestRecord[];
  incomingTransfers: PeerTransferRecord[];
  onNavigate: (tab: 'send' | 'wallet' | 'activity' | 'requests') => void;
  onQuickSend: (contact: QuickContact) => void;
  onSelectMode: (mode: 'send' | 'request' | 'receive') => void;
  onSettleRequest: (req: MoneyRequestRecord, action: 'paid' | 'declined') => Promise<void>;
  onClaimTransfer: (transfer: PeerTransferRecord) => Promise<void>;
}

export const SummaryView: React.FC<SummaryViewProps> = ({
  wallet,
  paymentMethods,
  transactions,
  requests,
  incomingTransfers,
  onNavigate,
  onQuickSend,
  onSelectMode,
  onSettleRequest,
  onClaimTransfer,
}) => {
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, boolean>>({});

  const openRequests = requests.filter((r) => r.status === 'open');
  const unclaimedPayments = incomingTransfers.filter((t) => t.kind === 'payment');
  const recentTransactions = transactions.slice(0, 5);
  const primaryMethod = paymentMethods.find((m) => m.isPrimary) || paymentMethods[0];

  const handleSettle = async (req: MoneyRequestRecord, action: 'paid' | 'declined') => {
    setActionError(null);
    setSettlingId(req.id);
    try {
      await onSettleRequest(req, action);
    } catch (err) {
      setActionError(formatActionError(err, 'Could not update request.'));
    } finally {
      setSettlingId(null);
    }
  };

  const handleClaim = async (transfer: PeerTransferRecord) => {
    setActionError(null);
    setSettlingId(transfer.id);
    try {
      await onClaimTransfer(transfer);
    } catch (err) {
      setActionError(formatActionError(err, 'Could not claim transfer.'));
    } finally {
      setSettlingId(null);
    }
  };

  return (
    <div className="space-y-8">
      {actionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-xs font-medium underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Incoming Peer Transfers Ready to Claim */}
      {unclaimedPayments.length > 0 && (
        <div className="border border-[#BBF7D0] bg-[#F0FDF4] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#16A34A]">
                Money Received · Action Required
              </p>
              <p className="mt-1 text-sm font-medium text-[#0F172A]">
                {unclaimedPayments[0].senderName} sent you{' '}
                <span className="font-mono font-bold tabular-nums">
                  {formatCents(unclaimedPayments[0].amountCents, wallet.currency)}
                </span>
                {unclaimedPayments.length > 1 && ` (+${unclaimedPayments.length - 1} more)`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={settlingId === unclaimedPayments[0].id}
                onClick={() => handleClaim(unclaimedPayments[0])}
                className="min-h-[38px] bg-[#16A34A] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#15803D] disabled:opacity-60"
              >
                {settlingId === unclaimedPayments[0].id
                  ? 'Accepting...'
                  : 'Accept into Balance'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectMode('receive');
                  onNavigate('send');
                }}
                className="min-h-[38px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#0F172A]"
              >
                View All ({unclaimedPayments.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Grid: Balance Hero + Quick Actions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-7">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[#E2E8F0] pb-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-[#475569]">
                PayFlow Balance · {wallet.currency}
              </p>
              <p className="mt-2 font-mono text-4xl font-semibold tracking-tight text-[#0F172A] tabular-nums sm:text-5xl">
                {formatCents(wallet.balanceCents, wallet.currency)}
              </p>
              <p className="mt-1.5 text-xs text-[#475569]">
                Account {wallet.handle} · Available immediately for transfers and checkout
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="min-h-[40px] border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#003087] whitespace-nowrap transition-colors hover:border-[#003087] hover:bg-[#F8FAFC]"
            >
              Add / Withdraw
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => {
                onSelectMode('send');
                onNavigate('send');
              }}
              className="flex min-h-[44px] items-center justify-center gap-2 bg-[#003087] px-4 py-2.5 text-sm font-medium text-white whitespace-nowrap transition-colors hover:bg-[#0070BA]"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              Send Money
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectMode('receive');
                onNavigate('send');
              }}
              className="flex min-h-[44px] items-center justify-center gap-2 border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] whitespace-nowrap transition-colors hover:border-[#003087] hover:text-[#003087]"
            >
              <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
              Receive / Request
            </button>
            <button
              type="button"
              onClick={() => onNavigate('wallet')}
              className="flex min-h-[44px] items-center justify-center gap-2 border border-[#CBD5E1] bg-white px-4 py-2.5 text-sm font-medium text-[#0F172A] whitespace-nowrap transition-colors hover:border-[#003087] hover:text-[#003087]"
            >
              <Wallet className="h-4 w-4" aria-hidden="true" />
              Link Card or Bank
            </button>
          </div>
        </div>

        {/* Send Again Quick Contacts */}
        <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-5">
          <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-4">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Send Again
            </h2>
            <button
              type="button"
              onClick={() => {
                onSelectMode('send');
                onNavigate('send');
              }}
              className="text-xs font-medium text-[#0070BA] hover:underline"
            >
              New recipient
            </button>
          </div>

          <div className="mt-5 divide-y divide-[#E2E8F0]">
            {QUICK_CONTACTS.map((contact) => (
              <div
                key={contact.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {!brokenAvatars[contact.id] ? (
                    <img
                      src={contact.avatarUrl}
                      alt={contact.name}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenAvatars((prev) => ({ ...prev, [contact.id]: true }))
                      }
                      className="h-10 w-10 shrink-0 rounded-full border border-[#E2E8F0] object-cover"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-[#EFF6FF] font-display text-xs font-semibold text-[#003087]">
                      {contact.name
                        .split(' ')
                        .map((n) => n[0])
                        .join('')}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#0F172A]">
                      {contact.name}
                    </p>
                    <p className="truncate text-xs text-[#475569]">{contact.handle}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onQuickSend(contact)}
                  className="min-h-[36px] shrink-0 border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#003087] whitespace-nowrap transition-colors hover:border-[#003087] hover:bg-[#F8FAFC]"
                >
                  Send
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Activity + Open Requests & Primary Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-[#E2E8F0] bg-white p-6 sm:p-8 lg:col-span-8">
          <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-4">
            <h2 className="font-display text-lg font-semibold text-[#0F172A]">
              Recent Activity
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs font-medium text-[#0070BA] hover:underline"
            >
              View full ledger
            </button>
          </div>

          {recentTransactions.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-[#0F172A]">No transfers recorded yet</p>
              <p className="mt-1 text-xs text-[#475569]">
                Send a payment or transfer funds from your linked bank to begin your ledger.
              </p>
              <button
                type="button"
                onClick={() => {
                  onSelectMode('send');
                  onNavigate('send');
                }}
                className="mt-4 min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-medium text-white"
              >
                Send First Payment
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {recentTransactions.map((tx) => {
                const isCredit = tx.direction === 'received' || tx.direction === 'deposit';
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-4 py-3.5"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]">
                        {isCredit ? (
                          <ArrowDownLeft className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                        ) : (
                          <ArrowUpRight className="h-4 w-4 text-[#0F172A]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#0F172A]">
                          {tx.counterpartyName}
                        </p>
                        <p className="truncate text-xs text-[#475569]">
                          {formatTimestamp(tx.createdAt)} · {tx.note || tx.fundingSource} ·{' '}
                          <span className="capitalize">{tx.status}</span>
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          isCredit ? 'text-[#16A34A]' : 'text-[#0F172A]'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatCents(tx.amountCents, wallet.currency)}
                      </p>
                      {tx.feeCents > 0 && (
                        <p className="font-mono text-[11px] text-[#64748B] tabular-nums">
                          Fee {formatCents(tx.feeCents, wallet.currency)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-6 lg:col-span-4">
          <div className="border border-[#E2E8F0] bg-white p-6">
            <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Open Requests
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('requests')}
                className="text-xs font-medium text-[#0070BA] hover:underline"
              >
                Manage ({openRequests.length})
              </button>
            </div>

            {openRequests.length === 0 ? (
              <p className="mt-4 text-xs text-[#475569]">
                No pending money requests awaiting action.
              </p>
            ) : (
              <div className="mt-4 space-y-4">
                {openRequests.slice(0, 2).map((req) => (
                  <div key={req.id} className="border-b border-[#E2E8F0] pb-4 last:border-b-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-[#0F172A]">
                        {req.counterpartyName}
                      </p>
                      <span className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                        {formatCents(req.amountCents, wallet.currency)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#475569]">
                      {req.kind === 'incoming' ? 'Requested from you' : 'Awaiting payment'} · {req.note}
                    </p>
                    {req.kind === 'incoming' && (
                      <div className="mt-3 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={settlingId === req.id}
                          onClick={() => handleSettle(req, 'paid')}
                          className="min-h-[36px] flex-1 bg-[#003087] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#0070BA] disabled:opacity-60"
                        >
                          {settlingId === req.id ? 'Processing...' : 'Pay Now'}
                        </button>
                        <button
                          type="button"
                          disabled={settlingId === req.id}
                          onClick={() => handleSettle(req, 'declined')}
                          className="min-h-[36px] border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                        >
                          Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border border-[#E2E8F0] bg-white p-6">
            <div className="flex items-baseline justify-between border-b border-[#E2E8F0] pb-3.5">
              <h2 className="font-display text-base font-semibold text-[#0F172A]">
                Primary Funding Source
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('wallet')}
                className="text-xs font-medium text-[#0070BA] hover:underline"
              >
                All ({paymentMethods.length})
              </button>
            </div>

            {primaryMethod ? (
              <div className="mt-4 flex items-center gap-3.5">
                <div className="flex h-10 w-12 shrink-0 items-center justify-center border border-[#E2E8F0] bg-[#F8FAFC] text-[#003087]">
                  {primaryMethod.kind === 'bank' ? (
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <CreditCard className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[#0F172A]">
                    {primaryMethod.institution}
                  </p>
                  <p className="font-mono text-xs text-[#475569] tabular-nums">
                    {primaryMethod.brand || primaryMethod.kind.toUpperCase()} ••{primaryMethod.last4} · Preferred
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-[#475569]">
                No linked bank or card yet. Add a funding method in Wallet.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
