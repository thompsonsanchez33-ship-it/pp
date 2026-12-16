import {
  CurrencyCode,
  MoneyRequestRecord,
  PaymentMethod,
  PaymentMethodKind,
  PeerTransferRecord,
  PublicHandleRecord,
  TransactionRecord,
  UserWallet,
} from '../types/wallet';

export interface WorkspaceSnapshot {
  wallet: UserWallet;
  paymentMethods: PaymentMethod[];
  transactions: TransactionRecord[];
  requests: MoneyRequestRecord[];
  incomingTransfers: PeerTransferRecord[];
}

export interface AuthResponse extends WorkspaceSnapshot {
  token: string;
}

// Session token kept strictly in memory (never localStorage/sessionStorage)
let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message =
      typeof data.error === 'string' && data.error
        ? data.error
        : `Request failed (${res.status}).`;
    throw new Error(message);
  }
  return data as T;
}

export async function signUpAccount(params: {
  fullName: string;
  email: string;
  password: string;
  handle?: string;
  currency?: CurrencyCode;
}): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setSessionToken(res.token);
  return res;
}

export async function signInAccount(params: {
  email: string;
  password: string;
}): Promise<AuthResponse> {
  const res = await apiFetch<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  setSessionToken(res.token);
  return res;
}

export async function signOutAccount(): Promise<void> {
  try {
    if (sessionToken) {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    }
  } finally {
    setSessionToken(null);
  }
}

export async function fetchWorkspace(): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>('/api/workspace');
}

export async function lookupRecipient(
  identifier: string
): Promise<PublicHandleRecord | null> {
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  const res = await apiFetch<{ recipient: PublicHandleRecord | null }>(
    `/api/recipients/lookup?identifier=${encodeURIComponent(trimmed)}`
  );
  return res.recipient;
}

export async function sendMoney(params: {
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  category: 'friends_family' | 'goods_services';
  note: string;
  fundingSource: string;
  payFromBalance: boolean;
}): Promise<WorkspaceSnapshot & { txId: string; deliveredToMember: boolean }> {
  return apiFetch<WorkspaceSnapshot & { txId: string; deliveredToMember: boolean }>(
    '/api/transfers/send',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function claimIncomingTransfer(
  transferId: string
): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/transfers/${encodeURIComponent(transferId)}/claim`,
    { method: 'POST' }
  );
}

export async function declineIncomingTransfer(
  transferId: string
): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/transfers/${encodeURIComponent(transferId)}/decline`,
    { method: 'POST' }
  );
}

export async function createMoneyRequest(params: {
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  note: string;
}): Promise<WorkspaceSnapshot & { reqId: string; sentToMember: boolean }> {
  return apiFetch<WorkspaceSnapshot & { reqId: string; sentToMember: boolean }>(
    '/api/requests',
    {
      method: 'POST',
      body: JSON.stringify(params),
    }
  );
}

export async function payIncomingPeerRequest(params: {
  peerRequestId: string;
  payFromBalance?: boolean;
  fundingSource?: string;
}): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/requests/${encodeURIComponent(params.peerRequestId)}/pay-peer`,
    {
      method: 'POST',
      body: JSON.stringify({
        payFromBalance: params.payFromBalance ?? true,
        fundingSource: params.fundingSource ?? 'PayFlow Balance',
      }),
    }
  );
}

export async function settleMoneyRequest(params: {
  requestId: string;
  action: 'paid' | 'declined' | 'cancelled';
  payFromBalance?: boolean;
  fundingSource?: string;
}): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/requests/${encodeURIComponent(params.requestId)}/settle`,
    {
      method: 'POST',
      body: JSON.stringify({
        action: params.action,
        payFromBalance: params.payFromBalance ?? true,
        fundingSource: params.fundingSource ?? 'PayFlow Balance',
      }),
    }
  );
}

export async function transferBalance(params: {
  direction: 'deposit' | 'withdrawal';
  amountCents: number;
  bankLabel: string;
}): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>('/api/wallet/transfer', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function addPaymentMethod(params: {
  kind: PaymentMethodKind;
  brand: string;
  institution: string;
  cardholderName: string;
  last4: string;
  expiry: string;
  billingZip: string;
  isPrimary: boolean;
}): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>('/api/wallet/payment-methods', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export async function setPrimaryPaymentMethod(
  targetMethodId: string
): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/wallet/payment-methods/${encodeURIComponent(targetMethodId)}/primary`,
    { method: 'PATCH' }
  );
}

export async function removePaymentMethod(
  methodId: string
): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>(
    `/api/wallet/payment-methods/${encodeURIComponent(methodId)}`,
    { method: 'DELETE' }
  );
}

export async function updateCurrencyPreference(
  currency: CurrencyCode
): Promise<WorkspaceSnapshot> {
  return apiFetch<WorkspaceSnapshot>('/api/wallet/currency', {
    method: 'PATCH',
    body: JSON.stringify({ currency }),
  });
}
