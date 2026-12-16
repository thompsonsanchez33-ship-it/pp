import React, { useState } from 'react';
import {
  CurrencyCode,
  MoneyRequestRecord,
  PaymentMethod,
  PeerTransferRecord,
  formatCents,
  formatTimestamp,
} from '../types/wallet';
import { formatActionError } from '../utils/paymentValidation';

interface RequestsViewProps {
  requests: MoneyRequestRecord[];
  incomingPeerRequests: PeerTransferRecord[];
  paymentMethods: PaymentMethod[];
  balanceCents: number;
  currency: CurrencyCode;
  onSettleRequest: (
    req: MoneyRequestRecord,
    action: 'paid' | 'declined' | 'cancelled',
    funding?: { payFromBalance: boolean; fundingSource: string }
  ) => Promise<void>;
  onPayPeerRequest: (
    req: PeerTransferRecord,
    funding?: { payFromBalance: boolean; fundingSource: string }
  ) => Promise<void>;
  onDeclinePeerRequest: (transferId: string) => Promise<void>;
  onCreateNew: () => void;
}

export const RequestsView: React.FC<RequestsViewProps> = ({
  requests,
  incomingPeerRequests,
  paymentMethods,
  balanceCents,
  currency,
  onSettleRequest,
  onPayPeerRequest,
  onDeclinePeerRequest,
  onCreateNew,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [fundingId, setFundingId] = useState<string>('balance');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedMethod = paymentMethods.find((m) => m.id === fundingId);
  const fundingOption =
    fundingId === 'balance' || !selectedMethod
      ? { payFromBalance: true, fundingSource: 'PayFlow Balance' }
      : {
          payFromBalance: false,
          fundingSource: `${selectedMethod.institution} ••${selectedMethod.last4}`,
        };

  const handleAction = async (
    req: MoneyRequestRecord,
    action: 'paid' | 'declined' | 'cancelled'
  ) => {
    setErrorMsg(null);
    setBusyId(req.id);
    try {
      await onSettleRequest(req, action, action === 'paid' ? fundingOption : undefined);
    } catch (err) {
      setErrorMsg(formatActionError(err, 'Unable to update request.'));
    } finally {
      setBusyId(null);
    }
  };

  const handlePeerPay = async (req: PeerTransferRecord) => {
    setErrorMsg(null);
    setBusyId(req.id);
    try {
      await onPayPeerRequest(req, fundingOption);
    } catch (err) {
      setErrorMsg(formatActionError(err, 'Unable to pay request.'));
    } finally {
      setBusyId(null);
    }
  };

  const handlePeerDecline = async (id: string) => {
    setErrorMsg(null);
    setBusyId(id);
    try {
      await onDeclinePeerRequest(id);
    } catch (err) {
      setErrorMsg(formatActionError(err, 'Unable to decline request.'));
    } finally {
      setBusyId(null);
    }
  };

  const hasOpenIncoming =
    incomingPeerRequests.length > 0 ||
    requests.some((r) => r.status === 'open' && r.kind === 'incoming');
  const hasAny = requests.length > 0 || incomingPeerRequests.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E2E8F0] bg-white p-6">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F172A]">
            Money Requests & Invoices
          </h1>
          <p className="text-xs text-[#475569]">
            Pay incoming requests from your balance or linked card, or manage outgoing payment requests
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0070BA]"
        >
          New Payment Request
        </button>
      </div>

      {hasOpenIncoming && (
        <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E2E8F0] bg-white px-6 py-4">
          <label htmlFor="requests-funding-source" className="text-xs font-semibold text-[#334155]">
            Pay incoming requests using:
          </label>
          <select
            id="requests-funding-source"
            value={fundingId}
            onChange={(e) => setFundingId(e.target.value)}
            className="min-h-[38px] w-full border border-[#CBD5E1] bg-white px-3 text-xs font-medium text-[#0F172A] sm:w-auto sm:min-w-[260px]"
          >
            <option value="balance">
              PayFlow Balance ({formatCents(balanceCents, currency)})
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

      {errorMsg && (
        <div
          role="alert"
          className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#DC2626]"
        >
          {errorMsg}
        </div>
      )}

      {!hasAny ? (
        <div className="border border-[#E2E8F0] bg-white p-12 text-center">
          <p className="text-sm font-semibold text-[#0F172A]">No money requests yet</p>
          <p className="mt-1 text-xs text-[#475569]">
            Create a request to collect shared expenses or client invoice payments.
          </p>
          <button
            type="button"
            onClick={onCreateNew}
            className="mt-4 min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-medium text-white"
          >
            Request Payment
          </button>
        </div>
      ) : (
        <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] bg-white">
          {incomingPeerRequests.map((req) => (
            <div
              key={`peer_${req.id}`}
              className="flex flex-col justify-between gap-4 bg-[#EFF6FF]/35 p-6 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-xs font-medium text-[#475569]">
                  Direct Member Request · {formatTimestamp(req.createdAt)} ·{' '}
                  <span className="font-semibold text-[#D97706]">Open</span>
                </p>
                <p className="mt-1 text-base font-semibold text-[#0F172A]">
                  {req.senderName}{' '}
                  <span className="text-xs font-normal text-[#64748B]">
                    ({req.senderHandle})
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-[#475569]">
                  {req.note || 'Payment request'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <span className="font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
                  {formatCents(req.amountCents, currency)}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handlePeerPay(req)}
                    className="min-h-[38px] bg-[#003087] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-50"
                  >
                    {busyId === req.id ? 'Sending...' : 'Pay Now'}
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handlePeerDecline(req.id)}
                    className="min-h-[38px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                  >
                    Decline
                  </button>
                </div>
              </div>
            </div>
          ))}

          {requests.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-4 p-6 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-xs font-medium text-[#475569]">
                  {req.kind === 'incoming' ? 'Incoming Request' : 'Outgoing Request'} ·{' '}
                  {formatTimestamp(req.createdAt)} ·{' '}
                  <span
                    className={`font-semibold capitalize ${
                      req.status === 'open'
                        ? 'text-[#D97706]'
                        : req.status === 'paid'
                          ? 'text-[#16A34A]'
                          : 'text-[#64748B]'
                    }`}
                  >
                    {req.status}
                  </span>
                </p>
                <p className="mt-1 text-base font-semibold text-[#0F172A]">
                  {req.counterpartyName}{' '}
                  <span className="text-xs font-normal text-[#64748B]">
                    ({req.counterpartyHandle})
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-[#475569]">
                  {req.note || 'No description'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <span className="font-mono text-xl font-semibold text-[#0F172A] tabular-nums">
                  {formatCents(req.amountCents, currency)}
                </span>

                {req.status === 'open' && req.kind === 'incoming' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req, 'paid')}
                      className="min-h-[38px] bg-[#003087] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-50"
                    >
                      {busyId === req.id ? 'Processing...' : 'Pay Now'}
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req, 'declined')}
                      className="min-h-[38px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A]"
                    >
                      Decline
                    </button>
                  </div>
                )}

                {req.status === 'open' && req.kind === 'outgoing' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req, 'paid')}
                      className="min-h-[38px] border border-[#16A34A] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#16A34A] hover:bg-[#F0FDF4]"
                    >
                      Mark Settled
                    </button>
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => handleAction(req, 'cancelled')}
                      className="min-h-[38px] border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
