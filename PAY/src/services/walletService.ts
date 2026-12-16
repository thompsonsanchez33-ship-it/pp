import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import {
  CurrencyCode,
  MoneyRequestRecord,
  PaymentMethodKind,
  PeerTransferRecord,
  PublicHandleRecord,
  TransactionCategory,
  UserWallet,
} from '../types/wallet';
import {
  normalizeEmailLookupKey,
  normalizeHandleLookupKey,
} from '../utils/paymentValidation';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

function deriveHandle(user: User): string {
  const base = (user.email?.split('@')[0] || user.displayName || 'member')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  return `@${(base || 'member').slice(0, 24)}`;
}

export async function ensureWalletInitialized(user: User): Promise<void> {
  const userPath = `users/${user.uid}`;
  const userRef = doc(db, 'users', user.uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const now = serverTimestamp();

  if (snap.exists()) {
    const existingWallet = snap.data() as UserWallet;
    await syncPublicHandles(user, existingWallet.displayName, existingWallet.handle);
    // Ensure legacy starter payment methods include tokenized metadata fields
    for (const legacyId of ['pm_chase_4821', 'pm_visa_9014']) {
      try {
        const pmRef = doc(db, 'users', user.uid, 'paymentMethods', legacyId);
        const pmSnap = await getDoc(pmRef);
        if (pmSnap.exists() && !pmSnap.data().brand) {
          const d = pmSnap.data();
          const mBatch = writeBatch(db);
          mBatch.delete(pmRef);
          mBatch.set(pmRef, {
            ownerId: user.uid,
            kind: d.kind || 'bank',
            brand: d.kind === 'bank' ? 'Checking' : 'Visa',
            institution: d.institution || 'Linked Account',
            cardholderName: existingWallet.displayName,
            last4: d.last4 || '4821',
            expiry: d.expiry || 'N/A',
            billingZip: '10001',
            isPrimary: Boolean(d.isPrimary),
            createdAt: now,
            updatedAt: now,
          });
          await mBatch.commit();
        }
      } catch {
        // Ignore if already removed
      }
    }
    return;
  }

  let pendingPrefs: { displayName?: string; handle?: string; currency?: CurrencyCode } = {};
  try {
    const raw = localStorage.getItem('payflow_pending_signup_prefs');
    if (raw) {
      pendingPrefs = JSON.parse(raw);
      localStorage.removeItem('payflow_pending_signup_prefs');
    }
  } catch {
    // ignore storage errors
  }

  const displayName = (pendingPrefs.displayName || user.displayName || 'Account Holder').slice(0, 100);
  const email = (user.email || 'user@example.com').slice(0, 160);
  const rawHandle = (pendingPrefs.handle || '').trim().replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  let handle = rawHandle ? `@${rawHandle.slice(0, 24)}` : deriveHandle(user);
  const currency: CurrencyCode =
    pendingPrefs.currency === 'EUR' || pendingPrefs.currency === 'GBP'
      ? pendingPrefs.currency
      : 'USD';

  // Ensure handle does not collide with an existing member's handle
  try {
    const handleSnap = await getDoc(doc(db, 'publicHandles', normalizeHandleLookupKey(handle)));
    if (handleSnap.exists() && handleSnap.data()?.uid !== user.uid) {
      const suffix = user.uid.replace(/[^a-zA-Z0-9]/g, '').toLowerCase().slice(0, 4) || '01';
      handle = `@${handle.replace(/^@/, '').slice(0, 20)}${suffix}`;
    }
  } catch {
    // Proceed cleanly; publicHandles sync will also handle collisions non-fatally
  }

  const batch = writeBatch(db);

  batch.set(userRef, {
    uid: user.uid,
    displayName,
    email,
    handle,
    balanceCents: 250000, // $2,500.00 starter balance
    currency,
    createdAt: now,
    updatedAt: now,
  });

  // Two starter tokenized payment methods
  batch.set(doc(collection(db, 'users', user.uid, 'paymentMethods'), 'pm_chase_4821'), {
    ownerId: user.uid,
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
  });

  batch.set(doc(collection(db, 'users', user.uid, 'paymentMethods'), 'pm_visa_9014'), {
    ownerId: user.uid,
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
  });

  // Starter ledger entries
  const starterTxs = [
    {
      id: 'tx_starter_1',
      direction: 'received',
      status: 'completed',
      counterpartyName: 'Northstar Design Studio',
      counterpartyHandle: 'billing@northstar.studio',
      category: 'goods_services',
      amountCents: 145000,
      feeCents: 4365,
      note: 'Q4 product design retainer',
      fundingSource: 'PayFlow Balance',
    },
    {
      id: 'tx_starter_2',
      direction: 'sent',
      status: 'completed',
      counterpartyName: 'Marcus Vance',
      counterpartyHandle: 'marcus@vancearch.dev',
      category: 'friends_family',
      amountCents: 12450,
      feeCents: 0,
      note: 'Team dinner split',
      fundingSource: 'PayFlow Balance',
    },
    {
      id: 'tx_starter_3',
      direction: 'deposit',
      status: 'completed',
      counterpartyName: 'Chase Premier Checking',
      counterpartyHandle: 'ACH ••4821',
      category: 'bank_transfer',
      amountCents: 120000,
      feeCents: 0,
      note: 'Instant wallet top-up',
      fundingSource: 'Chase Premier Checking ••4821',
    },
  ];

  for (const tx of starterTxs) {
    batch.set(doc(collection(db, 'users', user.uid, 'transactions'), tx.id), {
      ownerId: user.uid,
      direction: tx.direction,
      status: tx.status,
      counterpartyName: tx.counterpartyName,
      counterpartyHandle: tx.counterpartyHandle,
      category: tx.category,
      amountCents: tx.amountCents,
      feeCents: tx.feeCents,
      note: tx.note,
      fundingSource: tx.fundingSource,
      createdAt: now,
      updatedAt: now,
    });
  }

  batch.set(doc(collection(db, 'users', user.uid, 'moneyRequests'), 'req_starter_1'), {
    ownerId: user.uid,
    kind: 'incoming',
    counterpartyName: 'Elena Rostova',
    counterpartyHandle: 'elena.rostova@studio.co',
    amountCents: 6800,
    note: 'Shared studio typography license',
    status: 'open',
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  await syncPublicHandles(user, displayName, handle);
}

async function syncPublicHandles(
  user: User,
  displayName: string,
  handle: string
): Promise<void> {
  const emailLower = user.email?.trim().toLowerCase() || '';
  const aliasEmail = emailLower.endsWith('@googlemail.com')
    ? emailLower.replace(/@googlemail\.com$/, '@gmail.com')
    : emailLower.endsWith('@gmail.com')
      ? emailLower.replace(/@gmail\.com$/, '@googlemail.com')
      : '';

  const keys = [
    ...(emailLower ? [normalizeEmailLookupKey(emailLower)] : []),
    ...(aliasEmail ? [normalizeEmailLookupKey(aliasEmail)] : []),
    normalizeHandleLookupKey(handle),
  ];

  for (const key of keys) {
    const ref = doc(db, 'publicHandles', key);
    try {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        const batch = writeBatch(db);
        batch.set(ref, {
          uid: user.uid,
          displayName,
          handle,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      }
    } catch {
      // Non-fatal sync if key already belongs to another handle
    }
  }
}

function sanitizeSenderHandle(handle: string): string {
  const cleaned = handle.trim().slice(0, 60);
  return cleaned.length >= 2 ? cleaned : '@member';
}

function normalizeRecipientIdentifier(identifier: string): string {
  let trimmed = identifier.trim();
  const meMatch = /^(?:https?:\/\/)?(?:www\.)?(?:paypal\.me|payflow\.me)\/([^/?#]+)/i.exec(trimmed);
  if (meMatch?.[1]) {
    trimmed = meMatch[1].startsWith('@') ? meMatch[1] : `@${meMatch[1]}`;
  }
  return trimmed;
}

export async function lookupRecipient(
  identifier: string
): Promise<PublicHandleRecord | null> {
  const trimmed = normalizeRecipientIdentifier(identifier);
  if (!trimmed) return null;

  const isEmail = trimmed.includes('@') && trimmed.includes('.');
  const key = isEmail
    ? normalizeEmailLookupKey(trimmed)
    : normalizeHandleLookupKey(trimmed);

  try {
    const snap = await getDoc(doc(db, 'publicHandles', key));
    if (snap.exists()) {
      return snap.data() as PublicHandleRecord;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `publicHandles/${key}`);
  }
}

export async function sendMoney(params: {
  uid: string;
  senderName: string;
  senderHandle: string;
  currentBalanceCents: number;
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  category: 'friends_family' | 'goods_services';
  note: string;
  fundingSource: string;
  payFromBalance: boolean;
}): Promise<{ txId: string; deliveredToMember: boolean }> {
  const {
    uid,
    senderName,
    senderHandle,
    currentBalanceCents,
    counterpartyName,
    counterpartyHandle,
    amountCents,
    category,
    note,
    fundingSource,
    payFromBalance,
  } = params;

  if (amountCents <= 0 || amountCents > 100000000) {
    throw new Error('Transfer amount must be between $0.01 and $1,000,000.00.');
  }

  const feeCents =
    category === 'goods_services' ? Math.round(amountCents * 0.0299) + 30 : 0;
  const totalDebitCents = amountCents + feeCents;

  if (payFromBalance && totalDebitCents > currentBalanceCents) {
    throw new Error(
      'Insufficient PayFlow balance for this transfer. Choose a linked card or add funds.'
    );
  }

  const cleanHandle = normalizeRecipientIdentifier(counterpartyHandle).slice(0, 120);
  const matchedRecipient = await lookupRecipient(cleanHandle);
  if (matchedRecipient && matchedRecipient.uid === uid) {
    throw new Error(
      'You cannot send money to your own account. Use Add Funds in Wallet to deposit.'
    );
  }

  const txId = makeId('tx');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  if (payFromBalance) {
    batch.update(doc(db, 'users', uid), {
      balanceCents: currentBalanceCents - totalDebitCents,
      updatedAt: now,
    });
  }

  const resolvedName = (
    matchedRecipient?.displayName ||
    counterpartyName ||
    cleanHandle.split('@')[0] ||
    'Recipient'
  )
    .trim()
    .slice(0, 100);

  batch.set(doc(db, 'users', uid, 'transactions', txId), {
    ownerId: uid,
    direction: 'sent',
    status: 'completed',
    counterpartyName: resolvedName || 'Recipient',
    counterpartyHandle: cleanHandle || 'recipient',
    category,
    amountCents,
    feeCents,
    note: note.trim().slice(0, 240),
    fundingSource: fundingSource.trim().slice(0, 80) || 'PayFlow Balance',
    createdAt: now,
    updatedAt: now,
  });

  // If recipient is a registered PayFlow member, write an atomic claimable transfer
  let deliveredToMember = false;
  if (matchedRecipient) {
    deliveredToMember = true;
    batch.set(doc(db, 'transfers', txId), {
      kind: 'payment',
      senderUid: uid,
      senderName: senderName.trim().slice(0, 100) || 'PayFlow Member',
      senderHandle: sanitizeSenderHandle(senderHandle),
      recipientUid: matchedRecipient.uid,
      recipientName: resolvedName || 'Recipient',
      recipientHandle: cleanHandle || matchedRecipient.handle,
      category,
      amountCents,
      feeCents,
      note: note.trim().slice(0, 240),
      status: 'unclaimed',
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    return { txId, deliveredToMember };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/transactions/${txId}`);
  }
}

export async function claimIncomingTransfer(
  uid: string,
  transfer: PeerTransferRecord
): Promise<void> {
  const transferRef = doc(db, 'transfers', transfer.id);
  const userRef = doc(db, 'users', uid);
  const txRef = doc(db, 'users', uid, 'transactions', `rx_${transfer.id}`);

  try {
    await runTransaction(db, async (transaction) => {
      const tSnap = await transaction.get(transferRef);
      const uSnap = await transaction.get(userRef);

      if (!tSnap.exists() || !uSnap.exists()) {
        throw new Error('Transfer or wallet record no longer exists.');
      }
      const tData = tSnap.data();
      if (tData.status !== 'unclaimed') {
        return; // Already claimed
      }
      const currentBal = (uSnap.data().balanceCents as number) || 0;
      const now = serverTimestamp();

      transaction.update(transferRef, {
        status: 'claimed',
        updatedAt: now,
      });

      transaction.update(userRef, {
        balanceCents: currentBal + (tData.amountCents as number),
        updatedAt: now,
      });

      transaction.set(txRef, {
        ownerId: uid,
        direction: 'received',
        status: 'completed',
        counterpartyName: (tData.senderName as string) || 'PayFlow Member',
        counterpartyHandle: (tData.senderHandle as string) || (tData.senderName as string) || '@member',
        category: tData.category,
        amountCents: tData.amountCents,
        feeCents: 0,
        note: (tData.note as string) || 'Received PayFlow transfer',
        fundingSource: 'PayFlow Instant Transfer',
        createdAt: now,
        updatedAt: now,
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transfers/${transfer.id}`);
  }
}

export async function declineIncomingTransfer(
  transferId: string
): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'transfers', transferId), {
    status: 'declined',
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transfers/${transferId}`);
  }
}

export async function createMoneyRequest(params: {
  uid: string;
  senderName: string;
  senderHandle: string;
  counterpartyName: string;
  counterpartyHandle: string;
  amountCents: number;
  note: string;
}): Promise<{ reqId: string; sentToMember: boolean }> {
  const reqId = makeId('req');
  const cleanHandle = normalizeRecipientIdentifier(params.counterpartyHandle).slice(0, 120);
  const matchedRecipient = await lookupRecipient(cleanHandle);
  if (matchedRecipient && matchedRecipient.uid === params.uid) {
    throw new Error('You cannot request money from your own account.');
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();
  const resolvedName = (
    matchedRecipient?.displayName ||
    params.counterpartyName ||
    cleanHandle.split('@')[0] ||
    'Recipient'
  )
    .trim()
    .slice(0, 100);

  batch.set(doc(db, 'users', params.uid, 'moneyRequests', reqId), {
    ownerId: params.uid,
    kind: 'outgoing',
    counterpartyName: resolvedName || 'Recipient',
    counterpartyHandle: cleanHandle || 'recipient',
    amountCents: params.amountCents,
    note: params.note.trim().slice(0, 240),
    status: 'open',
    createdAt: now,
    updatedAt: now,
  });

  let sentToMember = false;
  if (matchedRecipient) {
    sentToMember = true;
    batch.set(doc(db, 'transfers', reqId), {
      kind: 'request',
      senderUid: params.uid,
      senderName: params.senderName.trim().slice(0, 100) || 'PayFlow Member',
      senderHandle: sanitizeSenderHandle(params.senderHandle),
      recipientUid: matchedRecipient.uid,
      recipientName: resolvedName || 'Recipient',
      recipientHandle: cleanHandle || matchedRecipient.handle,
      category: 'request',
      amountCents: params.amountCents,
      feeCents: 0,
      note: params.note.trim().slice(0, 240),
      status: 'unclaimed',
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
    return { reqId, sentToMember };
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${params.uid}/moneyRequests/${reqId}`
    );
  }
}

export async function payIncomingPeerRequest(params: {
  uid: string;
  payerName: string;
  payerHandle: string;
  peerRequest: PeerTransferRecord;
  currentBalanceCents: number;
  payFromBalance?: boolean;
  fundingSource?: string;
}): Promise<void> {
  const {
    uid,
    payerName,
    payerHandle,
    peerRequest,
    currentBalanceCents,
    payFromBalance = true,
    fundingSource = 'PayFlow Balance',
  } = params;

  if (payFromBalance && peerRequest.amountCents > currentBalanceCents) {
    throw new Error(
      'Insufficient PayFlow balance to pay this request. Select a linked card or add funds in Wallet.'
    );
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();
  const payTxId = makeId('tx');

  // 1. Mark the request claimed
  batch.update(doc(db, 'transfers', peerRequest.id), {
    status: 'claimed',
    updatedAt: now,
  });

  // 2. Debit payer's balance if paying from balance & record sent transaction
  if (payFromBalance) {
    batch.update(doc(db, 'users', uid), {
      balanceCents: currentBalanceCents - peerRequest.amountCents,
      updatedAt: now,
    });
  }

  batch.set(doc(db, 'users', uid, 'transactions', payTxId), {
    ownerId: uid,
    direction: 'sent',
    status: 'completed',
    counterpartyName: peerRequest.senderName || 'PayFlow Member',
    counterpartyHandle: peerRequest.senderHandle || '@member',
    category: 'request',
    amountCents: peerRequest.amountCents,
    feeCents: 0,
    note: peerRequest.note || 'Paid payment request',
    fundingSource: fundingSource.trim().slice(0, 80) || 'PayFlow Balance',
    createdAt: now,
    updatedAt: now,
  });

  // 3. Deliver payment transfer back to original requester
  batch.set(doc(db, 'transfers', payTxId), {
    kind: 'payment',
    senderUid: uid,
    senderName: payerName.trim().slice(0, 100) || 'PayFlow Member',
    senderHandle: sanitizeSenderHandle(payerHandle),
    recipientUid: peerRequest.senderUid,
    recipientName: peerRequest.senderName || 'PayFlow Member',
    recipientHandle: peerRequest.senderHandle || '@member',
    category: 'request',
    amountCents: peerRequest.amountCents,
    feeCents: 0,
    note: peerRequest.note || 'Fulfilled payment request',
    status: 'unclaimed',
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transfers/${peerRequest.id}`);
  }
}

export async function settleMoneyRequest(params: {
  uid: string;
  request: MoneyRequestRecord;
  action: 'paid' | 'declined' | 'cancelled';
  currentBalanceCents: number;
  payFromBalance?: boolean;
  fundingSource?: string;
}): Promise<void> {
  const {
    uid,
    request,
    action,
    currentBalanceCents,
    payFromBalance = true,
    fundingSource = 'PayFlow Balance',
  } = params;

  if (
    action === 'paid' &&
    request.kind === 'incoming' &&
    payFromBalance &&
    request.amountCents > currentBalanceCents
  ) {
    throw new Error(
      'Insufficient PayFlow balance to pay this request. Select a linked card or add funds in Wallet.'
    );
  }

  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'users', uid, 'moneyRequests', request.id), {
    status: action,
    updatedAt: now,
  });

  if (action === 'paid') {
    const isIncomingBill = request.kind === 'incoming';
    if (!isIncomingBill || payFromBalance) {
      const nextBalance = isIncomingBill
        ? currentBalanceCents - request.amountCents
        : currentBalanceCents + request.amountCents;

      batch.update(doc(db, 'users', uid), {
        balanceCents: nextBalance,
        updatedAt: now,
      });
    }

    const txId = makeId('tx');
    batch.set(doc(db, 'users', uid, 'transactions', txId), {
      ownerId: uid,
      direction: isIncomingBill ? 'sent' : 'received',
      status: 'completed',
      counterpartyName: request.counterpartyName,
      counterpartyHandle: request.counterpartyHandle,
      category: 'request' as TransactionCategory,
      amountCents: request.amountCents,
      feeCents: 0,
      note: request.note || 'Settled money request',
      fundingSource: isIncomingBill
        ? fundingSource.trim().slice(0, 80) || 'PayFlow Balance'
        : 'PayFlow Balance',
      createdAt: now,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}/moneyRequests/${request.id}`);
  }
}

export async function transferBalance(params: {
  uid: string;
  currentBalanceCents: number;
  direction: 'deposit' | 'withdrawal';
  amountCents: number;
  bankLabel: string;
}): Promise<void> {
  const { uid, currentBalanceCents, direction, amountCents, bankLabel } = params;

  if (amountCents <= 0 || amountCents > 100000000) {
    throw new Error('Transfer amount must be positive.');
  }
  if (direction === 'withdrawal' && amountCents > currentBalanceCents) {
    throw new Error('Withdrawal amount exceeds your available PayFlow balance.');
  }

  const nextBalance =
    direction === 'deposit'
      ? currentBalanceCents + amountCents
      : currentBalanceCents - amountCents;

  const txId = makeId('tx');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  batch.update(doc(db, 'users', uid), {
    balanceCents: nextBalance,
    updatedAt: now,
  });

  batch.set(doc(db, 'users', uid, 'transactions', txId), {
    ownerId: uid,
    direction,
    status: 'completed',
    counterpartyName: bankLabel.slice(0, 100),
    counterpartyHandle: direction === 'deposit' ? 'Funding In' : 'Bank Transfer Out',
    category: 'bank_transfer',
    amountCents,
    feeCents: 0,
    note:
      direction === 'deposit'
        ? `Added funds via ${bankLabel}`
        : `Withdrawn to ${bankLabel}`,
    fundingSource: bankLabel.slice(0, 80),
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/transactions/${txId}`);
  }
}

export async function addPaymentMethod(params: {
  uid: string;
  kind: PaymentMethodKind;
  brand: string;
  institution: string;
  cardholderName: string;
  last4: string;
  expiry: string;
  billingZip: string;
  isPrimary: boolean;
  existingMethodIds?: string[];
}): Promise<void> {
  if (!/^[0-9]{4}$/.test(params.last4)) {
    throw new Error('Last 4 digits must be exactly 4 numeric digits.');
  }

  const methodId = makeId('pm');
  const batch = writeBatch(db);
  const now = serverTimestamp();

  if (params.isPrimary && params.existingMethodIds?.length) {
    for (const existingId of params.existingMethodIds) {
      batch.update(doc(db, 'users', params.uid, 'paymentMethods', existingId), {
        isPrimary: false,
        updatedAt: now,
      });
    }
  }

  const safeBrand = params.brand.trim().slice(0, 40);
  const safeInstitution = params.institution.trim().slice(0, 80);
  const safeHolder = params.cardholderName.trim().slice(0, 100);

  batch.set(doc(db, 'users', params.uid, 'paymentMethods', methodId), {
    ownerId: params.uid,
    kind: params.kind,
    brand: safeBrand.length >= 2 ? safeBrand : 'Card',
    institution: safeInstitution || 'Linked Card',
    cardholderName: safeHolder || 'Cardholder',
    last4: params.last4,
    expiry: params.kind === 'bank' ? 'N/A' : params.expiry.trim().slice(0, 7) || '12/29',
    billingZip: params.billingZip.trim().slice(0, 16) || '00000',
    isPrimary: params.isPrimary,
    createdAt: now,
    updatedAt: now,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `users/${params.uid}/paymentMethods/${methodId}`
    );
  }
}

export async function setPrimaryPaymentMethod(
  uid: string,
  targetMethodId: string,
  allMethodIds: string[]
): Promise<void> {
  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const id of allMethodIds) {
    batch.update(doc(db, 'users', uid, 'paymentMethods', id), {
      isPrimary: id === targetMethodId,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `users/${uid}/paymentMethods/${targetMethodId}`
    );
  }
}

export async function removePaymentMethod(uid: string, methodId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'paymentMethods', methodId));
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.DELETE,
      `users/${uid}/paymentMethods/${methodId}`
    );
  }
}

export async function updateCurrencyPreference(uid: string, currency: CurrencyCode): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'users', uid), {
    currency,
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}
