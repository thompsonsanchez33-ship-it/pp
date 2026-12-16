export type CurrencyCode = 'USD' | 'EUR' | 'GBP';

export interface UserWallet {
  uid: string;
  displayName: string;
  email: string;
  handle: string;
  balanceCents: number;
  currency: CurrencyCode;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export type PaymentMethodKind = 'bank' | 'debit' | 'credit';

export interface PaymentMethod {
  id: string;
  ownerId: string;
  kind: PaymentMethodKind;
  brand: string;
  institution: string;
  cardholderName: string;
  last4: string;
  expiry: string;
  billingZip: string;
  isPrimary: boolean;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export type TransactionDirection = 'sent' | 'received' | 'deposit' | 'withdrawal';
export type TransactionStatus = 'completed' | 'pending' | 'declined';
export type TransactionCategory =
  | 'friends_family'
  | 'goods_services'
  | 'bank_transfer'
  | 'request';

export interface TransactionRecord {
  id: string;
  ownerId: string;
  direction: TransactionDirection;
  status: TransactionStatus;
  counterpartyName: string;
  counterpartyHandle: string;
  category: TransactionCategory;
  amountCents: number;
  feeCents: number;
  note: string;
  fundingSource: string;
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface MoneyRequestRecord {
  id: string;
  ownerId: string;
  kind: 'incoming' | 'outgoing';
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  note: string;
  status: 'open' | 'paid' | 'declined' | 'cancelled';
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface PeerTransferRecord {
  id: string;
  kind: 'payment' | 'request';
  senderUid: string;
  senderName: string;
  senderHandle: string;
  recipientUid: string;
  recipientName: string;
  recipientHandle: string;
  category: 'friends_family' | 'goods_services' | 'request';
  amountCents: number;
  feeCents: number;
  note: string;
  status: 'unclaimed' | 'claimed' | 'declined' | 'cancelled';
  createdAt?: string | number;
  updatedAt?: string | number;
}

export interface PublicHandleRecord {
  uid: string;
  displayName: string;
  handle: string;
  updatedAt?: string | number;
}

export interface QuickContact {
  id: string;
  name: string;
  handle: string;
  role: string;
  avatarUrl: string;
}

export const HERO_MEDIA_URL = '/src/assets/images/fintech_hero_checkout_1797356537404.jpg';

export const QUICK_CONTACTS: QuickContact[] = [
  {
    id: 'elena',
    name: 'Elena Rostova',
    handle: 'elena.rostova@studio.co',
    role: 'Creative Director',
    avatarUrl: '/src/assets/images/contact_elena_avatar_1797356535854.jpg',
  },
  {
    id: 'marcus',
    name: 'Marcus Vance',
    handle: 'marcus@vancearch.dev',
    role: 'Systems Architect',
    avatarUrl: '/src/assets/images/contact_marcus_avatar_1797356535751.jpg',
  },
  {
    id: 'sofia',
    name: 'Sofia Chen',
    handle: 'sofia.chen@designlab.io',
    role: 'Product Designer',
    avatarUrl: '/src/assets/images/contact_sofia_avatar_1797356536962.jpg',
  },
];

export function formatCents(cents: number, currency: CurrencyCode = 'USD'): string {
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return cents < 0 ? `-${symbol}${formatted}` : `${symbol}${formatted}`;
}

export function parseDollarsToCents(input: string): number {
  const trimmed = input.trim();
  if (!trimmed || trimmed.startsWith('-')) return 0;
  const cleaned = trimmed.replace(/[$,\s]/g, '');
  if (!/^\d*(?:\.\d*)?$/.test(cleaned) || cleaned === '.') return 0;
  const value = Number.parseFloat(cleaned);
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100);
}

export function formatTimestamp(ts?: string | number): string {
  if (!ts) return 'Just now';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return 'Recent';
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return 'Recent';
  }
}
