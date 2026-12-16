import crypto from 'crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.resolve(path.dirname(__filename));

type CurrencyCode = 'USD' | 'EUR' | 'GBP';
type PaymentMethodKind = 'bank' | 'debit' | 'credit';

interface StoredUser {
  uid: string;
  email: string;
  canonicalEmail: string;
  passwordSalt: string;
  passwordHash: string;
  displayName: string;
  handle: string;
  balanceCents: number;
  currency: CurrencyCode;
  createdAt: number;
  updatedAt: number;
}

interface StoredPaymentMethod {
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
  createdAt: number;
  updatedAt: number;
}

interface StoredTransaction {
  id: string;
  ownerId: string;
  direction: 'sent' | 'received' | 'deposit' | 'withdrawal';
  status: 'completed' | 'pending' | 'declined';
  counterpartyName: string;
  counterpartyHandle: string;
  category: 'friends_family' | 'goods_services' | 'bank_transfer' | 'request';
  amountCents: number;
  feeCents: number;
  note: string;
  fundingSource: string;
  createdAt: number;
  updatedAt: number;
}

interface StoredMoneyRequest {
  id: string;
  ownerId: string;
  kind: 'incoming' | 'outgoing';
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  note: string;
  status: 'open' | 'paid' | 'declined' | 'cancelled';
  createdAt: number;
  updatedAt: number;
}

interface StoredPeerTransfer {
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
  createdAt: number;
  updatedAt: number;
}

interface StoreData {
  users: Record<string, StoredUser>;
  paymentMethods: Record<string, StoredPaymentMethod[]>;
  transactions: Record<string, StoredTransaction[]>;
  moneyRequests: Record<string, StoredMoneyRequest[]>;
  transfers: Record<string, StoredPeerTransfer>;
}

interface AuthedRequest extends Request {
  authUid?: string;
}

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'payflow-store.json');
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const revokedJtis = new Set<string>();

function createEmptyStore(): StoreData {
  return {
    users: {},
    paymentMethods: {},
    transactions: {},
    moneyRequests: {},
    transfers: {},
  };
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      return createEmptyStore();
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      users: parsed.users || {},
      paymentMethods: parsed.paymentMethods || {},
      transactions: parsed.transactions || {},
      moneyRequests: parsed.moneyRequests || {},
      transfers: parsed.transfers || {},
    };
  } catch {
    return createEmptyStore();
  }
}

let store: StoreData = loadStore();

function saveStore(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${STORE_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function canonicalizeEmail(email: string): string {
  const lower = email.trim().toLowerCase();
  if (lower.endsWith('@googlemail.com')) {
    return lower.replace(/@googlemail\.com$/, '@gmail.com');
  }
  return lower;
}

function normalizeHandle(raw: string): string {
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  return `@${(cleaned || 'member').slice(0, 24)}`;
}

function normalizeRecipientLookup(identifier: string): string {
  let trimmed = identifier.trim();
  const meMatch = /^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|payflow\.me)\/([^/?#]+)/i.exec(trimmed);
  if (meMatch?.[1]) {
    trimmed = meMatch[1].startsWith('@') ? meMatch[1] : `@${meMatch[1]}`;
  }
  return trimmed;
}

function findUserByIdentifier(identifier: string): StoredUser | null {
  const clean = normalizeRecipientLookup(identifier);
  if (!clean) return null;
  const isEmail = clean.includes('@') && clean.includes('.');
  if (isEmail) {
    const targetCanonical = canonicalizeEmail(clean);
    for (const user of Object.values(store.users)) {
      if (user.canonicalEmail === targetCanonical || user.email.toLowerCase() === clean.toLowerCase()) {
        return user;
      }
    }
    return null;
  }
  const targetHandle = normalizeHandle(clean);
  for (const user of Object.values(store.users)) {
    if (user.handle.toLowerCase() === targetHandle.toLowerCase()) {
      return user;
    }
  }
  return null;
}

function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const usedSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, usedSalt, 64).toString('hex');
  return { salt: usedSalt, hash };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (candidate.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(candidate, expectedBuf);
}

function signToken(uid: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      uid,
      jti: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + SESSION_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): { uid: string; jti: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      jti?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.jti || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    if (revokedJtis.has(parsed.jti)) {
      return null;
    }
    return { uid: parsed.uid, jti: parsed.jti };
  } catch {
    return null;
  }
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const verified = token ? verifyToken(token) : null;
  if (!verified || !store.users[verified.uid]) {
    res.status(401).json({ error: 'Authentication required. Please sign in again.' });
    return;
  }
  req.authUid = verified.uid;
  next();
}

function serializeWallet(user: StoredUser) {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    handle: user.handle,
    balanceCents: user.balanceCents,
    currency: user.currency,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function getWorkspaceForUser(uid: string) {
  const user = store.users[uid];
  const paymentMethods = (store.paymentMethods[uid] || []).slice(0, 20);
  const transactions = [...(store.transactions[uid] || [])]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);
  const requests = [...(store.moneyRequests[uid] || [])]
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);
  const incomingTransfers = Object.values(store.transfers)
    .filter((t) => t.recipientUid === uid && t.status === 'unclaimed')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 50);

  return {
    wallet: serializeWallet(user),
    paymentMethods,
    transactions,
    requests,
    incomingTransfers,
  };
}

function seedStarterData(uid: string, displayName: string, now: number): void {
  store.paymentMethods[uid] = [
    {
      id: 'pm_chase_4821',
      ownerId: uid,
      kind: 'bank',
      brand: 'Checking',
      institution: 'Chase Premier Checking',
      cardholderName: displayName,
      last4: '4821',
      expiry: 'N/A',
      billingZip: '10001',
      isPrimary: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'pm_visa_9014',
      ownerId: uid,
      kind: 'debit',
      brand: 'Visa',
      institution: 'Visa Platinum Debit',
      cardholderName: displayName,
      last4: '9014',
      expiry: '08/29',
      billingZip: '10001',
      isPrimary: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  store.transactions[uid] = [
    {
      id: 'tx_starter_1',
      ownerId: uid,
      direction: 'received',
      status: 'completed',
      counterpartyName: 'Northstar Design Studio',
      counterpartyHandle: 'billing@northstar.studio',
      category: 'goods_services',
      amountCents: 145000,
      feeCents: 4365,
      note: 'Q4 product design retainer',
      fundingSource: 'PayFlow Balance',
      createdAt: now - 3600_000,
      updatedAt: now - 3600_000,
    },
    {
      id: 'tx_starter_2',
      ownerId: uid,
      direction: 'sent',
      status: 'completed',
      counterpartyName: 'Marcus Vance',
      counterpartyHandle: 'marcus@vancearch.dev',
      category: 'friends_family',
      amountCents: 12450,
      feeCents: 0,
      note: 'Team dinner split',
      fundingSource: 'PayFlow Balance',
      createdAt: now - 7200_000,
      updatedAt: now - 7200_000,
    },
    {
      id: 'tx_starter_3',
      ownerId: uid,
      direction: 'deposit',
      status: 'completed',
      counterpartyName: 'Chase Premier Checking',
      counterpartyHandle: 'ACH ••4821',
      category: 'bank_transfer',
      amountCents: 120000,
      feeCents: 0,
      note: 'Instant wallet top-up',
      fundingSource: 'Chase Premier Checking ••4821',
      createdAt: now - 10800_000,
      updatedAt: now - 10800_000,
    },
  ];

  store.moneyRequests[uid] = [
    {
      id: 'req_starter_1',
      ownerId: uid,
      kind: 'incoming',
      counterpartyName: 'Elena Rostova',
      counterpartyHandle: 'elena.rostova@studio.co',
      amountCents: 6800,
      note: 'Shared studio typography license',
      status: 'open',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
    next();
  });

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({ ok: true });
  });

  // Auth Routes (100% standalone, no Firebase required)
  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 100) : '';
    const email = typeof body.email === 'string' ? body.email.trim().slice(0, 160) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const rawHandle = typeof body.handle === 'string' ? body.handle.trim() : '';
    const currency: CurrencyCode =
      body.currency === 'EUR' || body.currency === 'GBP' ? body.currency : 'USD';

    if (!fullName) {
      res.status(400).json({ error: 'Enter your full name to create your account.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Choose a password of at least 8 characters.' });
      return;
    }

    const canonical = canonicalizeEmail(email);
    const existing = Object.values(store.users).find((u) => u.canonicalEmail === canonical);
    if (existing) {
      res.status(409).json({
        error: 'An account with this email already exists. Switch to Log In to access it.',
      });
      return;
    }

    const uid = makeId('usr');
    let handle = rawHandle
      ? normalizeHandle(rawHandle)
      : normalizeHandle(email.split('@')[0] || fullName);
    const handleTaken = Object.values(store.users).some(
      (u) => u.handle.toLowerCase() === handle.toLowerCase()
    );
    if (handleTaken) {
      handle = `@${handle.replace(/^@/, '').slice(0, 19)}${uid.slice(-4)}`;
    }

    const { salt, hash } = hashPassword(password);
    const now = Date.now();
    const newUser: StoredUser = {
      uid,
      email,
      canonicalEmail: canonical,
      passwordSalt: salt,
      passwordHash: hash,
      displayName: fullName,
      handle,
      balanceCents: 250000,
      currency,
      createdAt: now,
      updatedAt: now,
    };

    store.users[uid] = newUser;
    seedStarterData(uid, fullName, now);
    saveStore();

    const token = signToken(uid);
    res.status(201).json({
      token,
      ...getWorkspaceForUser(uid),
    });
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Enter your email address and password.' });
      return;
    }

    const canonical = canonicalizeEmail(email);
    const user = Object.values(store.users).find(
      (u) => u.canonicalEmail === canonical || u.email.toLowerCase() === email.toLowerCase()
    );
    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({
        error: 'Incorrect email or password. Please check your credentials and try again.',
      });
      return;
    }

    const token = signToken(user.uid);
    res.json({
      token,
      ...getWorkspaceForUser(user.uid),
    });
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const verified = token ? verifyToken(token) : null;
    if (verified) {
      revokedJtis.add(verified.jti);
    }
    res.json({ ok: true });
  });

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json(getWorkspaceForUser(req.authUid!));
  });

  app.get('/api/recipients/lookup', requireAuth, (req: AuthedRequest, res: Response) => {
    const identifier = typeof req.query.identifier === 'string' ? req.query.identifier : '';
    const match = findUserByIdentifier(identifier);
    if (!match) {
      res.json({ recipient: null });
      return;
    }
    res.json({
      recipient: {
        uid: match.uid,
        displayName: match.displayName,
        handle: match.handle,
        updatedAt: match.updatedAt,
      },
    });
  });

  app.post('/api/transfers/send', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const body = (req.body || {}) as Record<string, unknown>;

    const counterpartyName =
      typeof body.counterpartyName === 'string' ? body.counterpartyName.trim().slice(0, 100) : '';
    const counterpartyHandle =
      typeof body.counterpartyHandle === 'string'
        ? normalizeRecipientLookup(body.counterpartyHandle).slice(0, 120)
        : '';
    const amountCents = typeof body.amountCents === 'number' ? Math.round(body.amountCents) : 0;
    const category =
      body.category === 'goods_services' ? 'goods_services' : 'friends_family';
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';
    const fundingSource =
      typeof body.fundingSource === 'string' && body.fundingSource.trim()
        ? body.fundingSource.trim().slice(0, 80)
        : 'PayFlow Balance';
    const payFromBalance = Boolean(body.payFromBalance);

    if (!counterpartyHandle) {
      res.status(400).json({ error: 'Enter a recipient email, @handle, or paypal.me link.' });
      return;
    }
    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 100_000_000) {
      res.status(400).json({
        error: 'Transfer amount must be between $0.01 and $1,000,000.00.',
      });
      return;
    }

    const feeCents = category === 'goods_services' ? Math.round(amountCents * 0.0299) + 30 : 0;
    const totalDebitCents = amountCents + feeCents;

    if (payFromBalance && totalDebitCents > user.balanceCents) {
      res.status(400).json({
        error: 'Insufficient PayFlow balance for this transfer. Choose a linked card or add funds.',
      });
      return;
    }

    const matchedRecipient = findUserByIdentifier(counterpartyHandle);
    if (matchedRecipient && matchedRecipient.uid === uid) {
      res.status(400).json({
        error: 'You cannot send money to your own account. Use Add Funds in Wallet to deposit.',
      });
      return;
    }

    const now = Date.now();
    const txId = makeId('tx');
    const resolvedName =
      matchedRecipient?.displayName ||
      counterpartyName ||
      counterpartyHandle.split('@')[0] ||
      'Recipient';

    if (payFromBalance) {
      user.balanceCents -= totalDebitCents;
      user.updatedAt = now;
    }

    if (!store.transactions[uid]) store.transactions[uid] = [];
    store.transactions[uid].push({
      id: txId,
      ownerId: uid,
      direction: 'sent',
      status: 'completed',
      counterpartyName: resolvedName,
      counterpartyHandle,
      category,
      amountCents,
      feeCents,
      note,
      fundingSource,
      createdAt: now,
      updatedAt: now,
    });

    let deliveredToMember = false;
    if (matchedRecipient) {
      deliveredToMember = true;
      store.transfers[txId] = {
        id: txId,
        kind: 'payment',
        senderUid: uid,
        senderName: user.displayName,
        senderHandle: user.handle,
        recipientUid: matchedRecipient.uid,
        recipientName: resolvedName,
        recipientHandle: counterpartyHandle,
        category,
        amountCents,
        feeCents,
        note,
        status: 'unclaimed',
        createdAt: now,
        updatedAt: now,
      };
    }

    saveStore();
    res.json({ txId, deliveredToMember, ...getWorkspaceForUser(uid) });
  });

  app.post('/api/transfers/:id/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const transfer = store.transfers[req.params.id];

    if (!transfer || transfer.recipientUid !== uid) {
      res.status(404).json({ error: 'Transfer record not found.' });
      return;
    }

    if (transfer.status === 'unclaimed') {
      const now = Date.now();
      transfer.status = 'claimed';
      transfer.updatedAt = now;

      user.balanceCents += transfer.amountCents;
      user.updatedAt = now;

      if (!store.transactions[uid]) store.transactions[uid] = [];
      store.transactions[uid].push({
        id: `rx_${transfer.id}`,
        ownerId: uid,
        direction: 'received',
        status: 'completed',
        counterpartyName: transfer.senderName || 'PayFlow Member',
        counterpartyHandle: transfer.senderHandle || '@member',
        category: transfer.category,
        amountCents: transfer.amountCents,
        feeCents: 0,
        note: transfer.note || 'Received PayFlow transfer',
        fundingSource: 'PayFlow Instant Transfer',
        createdAt: now,
        updatedAt: now,
      });
      saveStore();
    }

    res.json(getWorkspaceForUser(uid));
  });

  app.post('/api/transfers/:id/decline', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const transfer = store.transfers[req.params.id];
    if (!transfer || transfer.recipientUid !== uid) {
      res.status(404).json({ error: 'Transfer record not found.' });
      return;
    }
    if (transfer.status === 'unclaimed') {
      transfer.status = 'declined';
      transfer.updatedAt = Date.now();
      saveStore();
    }
    res.json(getWorkspaceForUser(uid));
  });

  app.post('/api/requests', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const body = (req.body || {}) as Record<string, unknown>;

    const counterpartyName =
      typeof body.counterpartyName === 'string' ? body.counterpartyName.trim().slice(0, 100) : '';
    const counterpartyHandle =
      typeof body.counterpartyHandle === 'string'
        ? normalizeRecipientLookup(body.counterpartyHandle).slice(0, 120)
        : '';
    const amountCents = typeof body.amountCents === 'number' ? Math.round(body.amountCents) : 0;
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 240) : '';

    if (!counterpartyHandle) {
      res.status(400).json({ error: 'Enter a recipient email, @handle, or paypal.me link.' });
      return;
    }
    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 100_000_000) {
      res.status(400).json({ error: 'Request amount must be between $0.01 and $1,000,000.00.' });
      return;
    }

    const matchedRecipient = findUserByIdentifier(counterpartyHandle);
    if (matchedRecipient && matchedRecipient.uid === uid) {
      res.status(400).json({ error: 'You cannot request money from your own account.' });
      return;
    }

    const now = Date.now();
    const reqId = makeId('req');
    const resolvedName =
      matchedRecipient?.displayName ||
      counterpartyName ||
      counterpartyHandle.split('@')[0] ||
      'Recipient';

    if (!store.moneyRequests[uid]) store.moneyRequests[uid] = [];
    store.moneyRequests[uid].push({
      id: reqId,
      ownerId: uid,
      kind: 'outgoing',
      counterpartyName: resolvedName,
      counterpartyHandle,
      amountCents,
      note,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    });

    let sentToMember = false;
    if (matchedRecipient) {
      sentToMember = true;
      store.transfers[reqId] = {
        id: reqId,
        kind: 'request',
        senderUid: uid,
        senderName: user.displayName,
        senderHandle: user.handle,
        recipientUid: matchedRecipient.uid,
        recipientName: resolvedName,
        recipientHandle: counterpartyHandle,
        category: 'request',
        amountCents,
        feeCents: 0,
        note,
        status: 'unclaimed',
        createdAt: now,
        updatedAt: now,
      };
    }

    saveStore();
    res.json({ reqId, sentToMember, ...getWorkspaceForUser(uid) });
  });

  app.post('/api/requests/:id/pay-peer', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const peerRequest = store.transfers[req.params.id];
    const body = (req.body || {}) as Record<string, unknown>;
    const payFromBalance = body.payFromBalance !== false;
    const fundingSource =
      typeof body.fundingSource === 'string' && body.fundingSource.trim()
        ? body.fundingSource.trim().slice(0, 80)
        : 'PayFlow Balance';

    if (!peerRequest || peerRequest.recipientUid !== uid || peerRequest.kind !== 'request') {
      res.status(404).json({ error: 'Payment request not found.' });
      return;
    }
    if (peerRequest.status !== 'unclaimed') {
      res.status(400).json({ error: 'This payment request has already been handled.' });
      return;
    }
    if (payFromBalance && peerRequest.amountCents > user.balanceCents) {
      res.status(400).json({
        error:
          'Insufficient PayFlow balance to pay this request. Select a linked card or add funds in Wallet.',
      });
      return;
    }

    const now = Date.now();
    const payTxId = makeId('tx');
    peerRequest.status = 'claimed';
    peerRequest.updatedAt = now;

    if (payFromBalance) {
      user.balanceCents -= peerRequest.amountCents;
      user.updatedAt = now;
    }

    if (!store.transactions[uid]) store.transactions[uid] = [];
    store.transactions[uid].push({
      id: payTxId,
      ownerId: uid,
      direction: 'sent',
      status: 'completed',
      counterpartyName: peerRequest.senderName,
      counterpartyHandle: peerRequest.senderHandle,
      category: 'request',
      amountCents: peerRequest.amountCents,
      feeCents: 0,
      note: peerRequest.note || 'Paid payment request',
      fundingSource,
      createdAt: now,
      updatedAt: now,
    });

    store.transfers[payTxId] = {
      id: payTxId,
      kind: 'payment',
      senderUid: uid,
      senderName: user.displayName,
      senderHandle: user.handle,
      recipientUid: peerRequest.senderUid,
      recipientName: peerRequest.senderName,
      recipientHandle: peerRequest.senderHandle,
      category: 'request',
      amountCents: peerRequest.amountCents,
      feeCents: 0,
      note: peerRequest.note || 'Fulfilled payment request',
      status: 'unclaimed',
      createdAt: now,
      updatedAt: now,
    };

    saveStore();
    res.json(getWorkspaceForUser(uid));
  });

  app.post('/api/requests/:id/settle', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const list = store.moneyRequests[uid] || [];
    const target = list.find((r) => r.id === req.params.id);
    const body = (req.body || {}) as Record<string, unknown>;
    const action = body.action;
    const payFromBalance = body.payFromBalance !== false;
    const fundingSource =
      typeof body.fundingSource === 'string' && body.fundingSource.trim()
        ? body.fundingSource.trim().slice(0, 80)
        : 'PayFlow Balance';

    if (!target) {
      res.status(404).json({ error: 'Request not found.' });
      return;
    }
    if (action !== 'paid' && action !== 'declined' && action !== 'cancelled') {
      res.status(400).json({ error: 'Invalid request action.' });
      return;
    }
    if (target.status !== 'open') {
      res.status(400).json({ error: 'This request is already closed.' });
      return;
    }

    if (
      action === 'paid' &&
      target.kind === 'incoming' &&
      payFromBalance &&
      target.amountCents > user.balanceCents
    ) {
      res.status(400).json({
        error:
          'Insufficient PayFlow balance to pay this request. Select a linked card or add funds in Wallet.',
      });
      return;
    }

    const now = Date.now();
    target.status = action;
    target.updatedAt = now;

    if (action === 'paid') {
      const isIncomingBill = target.kind === 'incoming';
      if (!isIncomingBill || payFromBalance) {
        user.balanceCents = isIncomingBill
          ? user.balanceCents - target.amountCents
          : user.balanceCents + target.amountCents;
        user.updatedAt = now;
      }

      if (!store.transactions[uid]) store.transactions[uid] = [];
      store.transactions[uid].push({
        id: makeId('tx'),
        ownerId: uid,
        direction: isIncomingBill ? 'sent' : 'received',
        status: 'completed',
        counterpartyName: target.counterpartyName,
        counterpartyHandle: target.counterpartyHandle,
        category: 'request',
        amountCents: target.amountCents,
        feeCents: 0,
        note: target.note || 'Settled money request',
        fundingSource: isIncomingBill ? fundingSource : 'PayFlow Balance',
        createdAt: now,
        updatedAt: now,
      });
    }

    saveStore();
    res.json(getWorkspaceForUser(uid));
  });

  app.post('/api/wallet/transfer', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const user = store.users[uid];
    const body = (req.body || {}) as Record<string, unknown>;
    const direction = body.direction === 'withdrawal' ? 'withdrawal' : 'deposit';
    const amountCents = typeof body.amountCents === 'number' ? Math.round(body.amountCents) : 0;
    const bankLabel =
      typeof body.bankLabel === 'string' && body.bankLabel.trim()
        ? body.bankLabel.trim().slice(0, 100)
        : 'Linked Account';

    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 100_000_000) {
      res.status(400).json({ error: 'Transfer amount must be positive.' });
      return;
    }
    if (direction === 'withdrawal' && amountCents > user.balanceCents) {
      res.status(400).json({
        error: 'Withdrawal amount exceeds your available PayFlow balance.',
      });
      return;
    }

    const now = Date.now();
    user.balanceCents =
      direction === 'deposit' ? user.balanceCents + amountCents : user.balanceCents - amountCents;
    user.updatedAt = now;

    if (!store.transactions[uid]) store.transactions[uid] = [];
    store.transactions[uid].push({
      id: makeId('tx'),
      ownerId: uid,
      direction,
      status: 'completed',
      counterpartyName: bankLabel,
      counterpartyHandle: direction === 'deposit' ? 'Funding In' : 'Bank Transfer Out',
      category: 'bank_transfer',
      amountCents,
      feeCents: 0,
      note:
        direction === 'deposit' ? `Added funds via ${bankLabel}` : `Withdrawn to ${bankLabel}`,
      fundingSource: bankLabel.slice(0, 80),
      createdAt: now,
      updatedAt: now,
    });

    saveStore();
    res.json(getWorkspaceForUser(uid));
  });

  app.post('/api/wallet/payment-methods', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const body = (req.body || {}) as Record<string, unknown>;
    const kind: PaymentMethodKind =
      body.kind === 'credit' || body.kind === 'debit' || body.kind === 'bank'
        ? body.kind
        : 'credit';
    const brand =
      typeof body.brand === 'string' && body.brand.trim().length >= 2
        ? body.brand.trim().slice(0, 40)
        : 'Card';
    const institution =
      typeof body.institution === 'string' && body.institution.trim()
        ? body.institution.trim().slice(0, 80)
        : 'Linked Card';
    const cardholderName =
      typeof body.cardholderName === 'string' && body.cardholderName.trim()
        ? body.cardholderName.trim().slice(0, 100)
        : store.users[uid].displayName;
    const last4 = typeof body.last4 === 'string' ? body.last4.trim() : '';
    const expiry =
      kind === 'bank'
        ? 'N/A'
        : typeof body.expiry === 'string' && body.expiry.trim()
          ? body.expiry.trim().slice(0, 7)
          : '12/29';
    const billingZip =
      typeof body.billingZip === 'string' && body.billingZip.trim()
        ? body.billingZip.trim().slice(0, 16)
        : '00000';
    const isPrimary = Boolean(body.isPrimary);

    if (!/^[0-9]{4}$/.test(last4)) {
      res.status(400).json({ error: 'Last 4 digits must be exactly 4 numeric digits.' });
      return;
    }

    const now = Date.now();
    if (!store.paymentMethods[uid]) store.paymentMethods[uid] = [];

    if (isPrimary) {
      for (const pm of store.paymentMethods[uid]) {
        pm.isPrimary = false;
        pm.updatedAt = now;
      }
    }

    store.paymentMethods[uid].push({
      id: makeId('pm'),
      ownerId: uid,
      kind,
      brand,
      institution,
      cardholderName,
      last4,
      expiry,
      billingZip,
      isPrimary: isPrimary || store.paymentMethods[uid].length === 0,
      createdAt: now,
      updatedAt: now,
    });

    saveStore();
    res.status(201).json(getWorkspaceForUser(uid));
  });

  app.patch(
    '/api/wallet/payment-methods/:id/primary',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.authUid!;
      const list = store.paymentMethods[uid] || [];
      const found = list.some((pm) => pm.id === req.params.id);
      if (!found) {
        res.status(404).json({ error: 'Payment method not found.' });
        return;
      }
      const now = Date.now();
      for (const pm of list) {
        pm.isPrimary = pm.id === req.params.id;
        pm.updatedAt = now;
      }
      saveStore();
      res.json(getWorkspaceForUser(uid));
    }
  );

  app.delete('/api/wallet/payment-methods/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const list = store.paymentMethods[uid] || [];
    const next = list.filter((pm) => pm.id !== req.params.id);
    if (next.length === list.length) {
      res.status(404).json({ error: 'Payment method not found.' });
      return;
    }
    if (next.length > 0 && !next.some((pm) => pm.isPrimary)) {
      next[0].isPrimary = true;
    }
    store.paymentMethods[uid] = next;
    saveStore();
    res.json(getWorkspaceForUser(uid));
  });

  app.patch('/api/wallet/currency', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.currency !== 'USD' && body.currency !== 'EUR' && body.currency !== 'GBP') {
      res.status(400).json({ error: 'Unsupported currency.' });
      return;
    }
    store.users[uid].currency = body.currency;
    store.users[uid].updatedAt = Date.now();
    saveStore();
    res.json(getWorkspaceForUser(uid));
  });

  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');

    if (fs.existsSync(distDir)) {
      app.use(
        '/assets',
        express.static(path.join(distDir, 'assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(
        '/src/assets',
        express.static(path.join(distDir, 'src/assets'), {
          maxAge: '1y',
          immutable: true,
        })
      );
      app.use(
        express.static(distDir, {
          index: false,
        })
      );
    }

    app.get('*', (_req: Request, res: Response) => {
      if (!fs.existsSync(indexHtmlPath)) {
        res
          .status(503)
          .send('Production build not found. Run "npm run build" before starting the server.');
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(indexHtmlPath);
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`PayFlow server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start PayFlow server:', err);
  process.exit(1);
});
