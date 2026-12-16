import React, { useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { LogOut, MailCheck, Menu, ShieldCheck, X } from 'lucide-react';
import {
  OperationType,
  auth,
  completeGoogleRedirectSignIn,
  db,
  handleFirestoreError,
  resendVerificationEmail,
  signOutAccount,
  testConnection,
} from './firebase';
import {
  addPaymentMethod,
  claimIncomingTransfer,
  createMoneyRequest,
  declineIncomingTransfer,
  ensureWalletInitialized,
  lookupRecipient,
  payIncomingPeerRequest,
  removePaymentMethod,
  sendMoney,
  setPrimaryPaymentMethod,
  settleMoneyRequest,
  transferBalance,
  updateCurrencyPreference,
} from './services/walletService';
import {
  CurrencyCode,
  HERO_MEDIA_URL,
  MoneyRequestRecord,
  PaymentMethod,
  PaymentMethodKind,
  PeerTransferRecord,
  QuickContact,
  TransactionRecord,
  UserWallet,
} from './types/wallet';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthPanel } from './components/AuthPanel';
import { SummaryView } from './components/SummaryView';
import { SendRequestView } from './components/SendRequestView';
import { WalletView } from './components/WalletView';
import { ActivityView } from './components/ActivityView';
import { RequestsView } from './components/RequestsView';
import { formatActionError } from './utils/paymentValidation';

type AppTab = 'summary' | 'send' | 'wallet' | 'activity' | 'requests';

const NAV_TABS: { id: AppTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'send', label: 'Send & Request' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'activity', label: 'Activity' },
  { id: 'requests', label: 'Requests' },
];

function PayFlowShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [checkingVerify, setCheckingVerify] = useState(false);

  const [wallet, setWallet] = useState<UserWallet | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [requests, setRequests] = useState<MoneyRequestRecord[]>([]);
  const [incomingTransfers, setIncomingTransfers] = useState<PeerTransferRecord[]>([]);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('summary');
  const [sendMode, setSendMode] = useState<'send' | 'request' | 'receive'>('send');
  const [prefilledContact, setPrefilledContact] = useState<QuickContact | null>(null);
  const [prefilledPayLink, setPrefilledPayLink] = useState<{
    handle: string;
    amount: string;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroBroken, setHeroBroken] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payHandle = params.get('pay');
    const payAmount = params.get('amount') || '25.00';
    if (payHandle) {
      setPrefilledPayLink({ handle: payHandle, amount: payAmount });
      setSendMode('send');
      setActiveTab('send');
    }

    testConnection();
    completeGoogleRedirectSignIn().catch((err) => {
      setAuthError(err instanceof Error ? err.message : 'Unable to complete Google sign-in.');
    });

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setAuthError(null);
      setUser(nextUser);
      setEmailVerified(Boolean(nextUser?.emailVerified));
      setAuthReady(true);

      if (nextUser && nextUser.emailVerified) {
        setLoadingWorkspace(true);
        try {
          await ensureWalletInitialized(nextUser);
        } catch (err) {
          setAuthError(err instanceof Error ? err.message : 'Unable to initialize wallet.');
        } finally {
          setLoadingWorkspace(false);
        }
      } else {
        setWallet(null);
        setPaymentMethods([]);
        setTransactions([]);
        setRequests([]);
        setIncomingTransfers([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const userPath = `users/${uid}`;
    const unsubWallet = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setWallet(snap.data() as UserWallet);
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, userPath)
    );

    const methodsPath = `users/${uid}/paymentMethods`;
    const unsubMethods = onSnapshot(
      query(collection(db, 'users', uid, 'paymentMethods'), limit(20)),
      (snap) => {
        setPaymentMethods(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentMethod, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, methodsPath)
    );

    const txPath = `users/${uid}/transactions`;
    const unsubTx = onSnapshot(
      query(
        collection(db, 'users', uid, 'transactions'),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setTransactions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TransactionRecord, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, txPath)
    );

    const reqPath = `users/${uid}/moneyRequests`;
    const unsubReq = onSnapshot(
      query(
        collection(db, 'users', uid, 'moneyRequests'),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setRequests(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MoneyRequestRecord, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, reqPath)
    );

    const transfersPath = 'transfers';
    const unsubTransfers = onSnapshot(
      query(
        collection(db, 'transfers'),
        where('recipientUid', '==', uid),
        where('status', '==', 'unclaimed'),
        limit(50)
      ),
      (snap) => {
        setIncomingTransfers(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PeerTransferRecord, 'id'>) }))
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, transfersPath)
    );

    return () => {
      unsubWallet();
      unsubMethods();
      unsubTx();
      unsubReq();
      unsubTransfers();
    };
  }, [authReady, uid, emailVerified]);

  const handleRefreshVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyMessage(null);
    setCheckingVerify(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      if (auth.currentUser.emailVerified) {
        setEmailVerified(true);
        setLoadingWorkspace(true);
        await ensureWalletInitialized(auth.currentUser);
        setLoadingWorkspace(false);
      } else {
        setVerifyMessage('Email not verified yet. Open the verification link sent to your inbox, then click again.');
      }
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : 'Unable to refresh status.');
    } finally {
      setCheckingVerify(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setVerifyMessage(null);
    try {
      await resendVerificationEmail(auth.currentUser);
      setVerifyMessage(`Verification email resent to ${auth.currentUser.email}.`);
    } catch (err) {
      setVerifyMessage(err instanceof Error ? err.message : 'Wait a moment before resending.');
    }
  };

  const scrollToAuth = (mode: 'signup' | 'signin') => {
    setAuthMode(mode);
    const el = document.getElementById('auth-panel');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleQuickSend = (contact: QuickContact) => {
    setPrefilledContact(contact);
    setSendMode('send');
    setActiveTab('send');
  };

  const navigateTab = (tab: AppTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  const incomingPeerRequests = incomingTransfers.filter((t) => t.kind === 'request');

  return (
    <div className="min-h-screen bg-[#F5F7FA] text-[#0F172A]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-[#003087] text-white">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-3.5">
          <button
            type="button"
            onClick={() => navigateTab('summary')}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            PayFlow
          </button>

          {user && emailVerified ? (
            <nav aria-label="Primary navigation" className="hidden items-center gap-6 md:flex">
              {NAV_TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => navigateTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'text-white underline decoration-white decoration-2 underline-offset-8'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav aria-label="Overview navigation" className="hidden items-center gap-6 md:flex">
              <a href="#personal" className="text-sm font-medium text-white/80 hover:text-white whitespace-nowrap shrink-0">
                Personal
              </a>
              <a href="#transfers" className="text-sm font-medium text-white/80 hover:text-white whitespace-nowrap shrink-0">
                Transfers
              </a>
              <a href="#protection" className="text-sm font-medium text-white/80 hover:text-white whitespace-nowrap shrink-0">
                Protection
              </a>
              <a href="#wallet-features" className="text-sm font-medium text-white/80 hover:text-white whitespace-nowrap shrink-0">
                Wallet
              </a>
            </nav>
          )}

          <div className="flex items-center gap-3 shrink-0">
            {user && emailVerified ? (
              <button
                type="button"
                onClick={() => {
                  setSendMode('send');
                  navigateTab('send');
                }}
                className="min-h-[38px] bg-white px-4 py-1.5 text-xs font-semibold text-[#003087] whitespace-nowrap shrink-0 transition-colors hover:bg-[#EFF6FF]"
              >
                Send Money
              </button>
            ) : user ? (
              <button
                type="button"
                onClick={() => signOutAccount()}
                className="min-h-[38px] bg-white px-4 py-1.5 text-xs font-semibold text-[#003087] whitespace-nowrap shrink-0 transition-colors hover:bg-[#EFF6FF]"
              >
                Switch Account
              </button>
            ) : (
              <button
                type="button"
                onClick={() => scrollToAuth('signup')}
                className="min-h-[38px] bg-white px-4 py-1.5 text-xs font-semibold text-[#003087] whitespace-nowrap shrink-0 transition-colors hover:bg-[#EFF6FF]"
              >
                Sign Up
              </button>
            )}

            {user && emailVerified && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                className="flex min-h-[38px] min-w-[38px] items-center justify-center border border-white/25 text-white md:hidden"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>
            )}
          </div>
        </div>

        {user && emailVerified && mobileMenuOpen && (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-white/15 bg-[#00256B] px-6 py-3 md:hidden"
          >
            <div className="flex flex-col divide-y divide-white/10">
              {NAV_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => navigateTab(tab.id)}
                  className={`py-3 text-left text-sm font-medium ${
                    activeTab === tab.id ? 'text-white' : 'text-white/75'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </nav>
        )}
      </header>

      {/* Signed-In Account Utility Strip */}
      {user && emailVerified && (
        <div className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-2.5 text-xs text-[#475569]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#0F172A]">
                {wallet?.displayName || user.displayName || 'Account Holder'}
              </span>
              <span aria-hidden="true">·</span>
              <span>{user.email}</span>
              {wallet?.handle && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#003087]">{wallet.handle}</span>
                </>
              )}
            </div>
            <button
              type="button"
              onClick={() => signOutAccount()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {!authReady ? (
        <main className="mx-auto max-w-[1200px] px-6 py-16">
          <div className="h-48 animate-pulse border border-[#E2E8F0] bg-white p-8" />
        </main>
      ) : user && !emailVerified ? (
        /* Email Verification Gate */
        <main className="mx-auto max-w-lg px-6 py-16">
          <div className="border border-[#E2E8F0] bg-white p-8">
            <div className="flex h-11 w-11 items-center justify-center border border-[#E2E8F0] bg-[#EFF6FF] text-[#003087]">
              <MailCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <h1 className="mt-4 font-display text-2xl font-bold text-[#0F172A]">
              Verify your email address
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#475569]">
              We sent a verification link to <strong className="text-[#0F172A]">{user.email}</strong>. Click the link in your inbox, then select below to unlock your PayFlow wallet.
            </p>

            {verifyMessage && (
              <p role="status" className="mt-4 border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#0F172A]">
                {verifyMessage}
              </p>
            )}

            <div className="mt-6 space-y-3">
              <button
                type="button"
                disabled={checkingVerify}
                onClick={handleRefreshVerification}
                className="min-h-[44px] w-full bg-[#003087] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0070BA] disabled:opacity-60"
              >
                {checkingVerify ? 'Checking Status...' : "I've Verified My Email"}
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="min-h-[40px] border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#003087]"
                >
                  Resend Email
                </button>
                <button
                  type="button"
                  onClick={() => signOutAccount()}
                  className="min-h-[40px] border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#DC2626]"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </main>
      ) : !user ? (
        /* Unauthenticated Welcome & Sign-Up / Sign-In Split */
        <main>
          <section id="personal" className="border-b border-[#E2E8F0] bg-white">
            <div className="mx-auto grid max-w-[1200px] grid-cols-1 items-start gap-10 px-6 py-12 lg:grid-cols-12 lg:py-16">
              <div className="space-y-6 lg:col-span-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#0070BA]">
                    Peer-to-Peer & Merchant Payments
                  </p>
                  <h1 className="mt-3 font-display text-4xl font-bold leading-[1.1] tracking-tight text-[#0F172A] sm:text-5xl">
                    Send, request, and manage money in one place
                  </h1>
                  <p className="mt-4 max-w-xl text-base leading-relaxed text-[#475569]">
                    Sign up in seconds to claim your PayFlow @handle, link debit or credit cards and checking accounts, and transfer funds live between members.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToAuth('signup')}
                    className="min-h-[44px] bg-[#003087] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0070BA]"
                  >
                    Create Free Account
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToAuth('signin')}
                    className="min-h-[44px] border border-[#CBD5E1] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:border-[#003087]"
                  >
                    Log In
                  </button>
                </div>

                <div className="overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC]">
                  {!heroBroken ? (
                    <img
                      src={HERO_MEDIA_URL}
                      alt="Matte navy payment card beside a modern aluminum laptop on a limestone desk"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroBroken(true)}
                      className="aspect-[16/9] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[16/9] w-full items-center justify-center bg-[#003087] p-8 text-white">
                      <p className="font-display text-2xl font-bold">PayFlow Digital Wallet</p>
                    </div>
                  )}
                </div>

                <p className="flex items-center gap-2 text-xs text-[#64748B]">
                  <ShieldCheck className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                  Luhn-verified card linking, instant cross-user P2P delivery, and $2,500.00 starter balance.
                </p>
              </div>

              <div className="lg:col-span-6">
                <AuthPanel
                  mode={authMode}
                  onModeChange={setAuthMode}
                  externalError={authError}
                  onClearExternalError={() => setAuthError(null)}
                />
              </div>
            </div>
          </section>

          <section id="transfers" className="mx-auto max-w-[1200px] px-6 py-14">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
              <div className="border border-[#E2E8F0] bg-white p-7">
                <p className="font-mono text-xs font-semibold text-[#0070BA]">01. P2P TRANSFERS</p>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0F172A]">
                  Send & Receive Live
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Send funds directly to any PayFlow member by email or @handle and accept incoming transfers into your balance in real time.
                </p>
              </div>
              <div id="protection" className="border border-[#E2E8F0] bg-white p-7">
                <p className="font-mono text-xs font-semibold text-[#0070BA]">02. CARD & BANK LINKING</p>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0F172A]">
                  Tokenized Real Cards
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Link Visa, Mastercard, American Express, and Discover cards with Luhn checksum validation and 9-digit ABA bank routing verification.
                </p>
              </div>
              <div id="wallet-features" className="border border-[#E2E8F0] bg-white p-7">
                <p className="font-mono text-xs font-semibold text-[#0070BA]">03. VERIFIED LEDGER</p>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0F172A]">
                  Receipts & CSV Export
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Inspect itemized receipts, filter by direction or memo, and export clean financial statements anytime.
                </p>
              </div>
            </div>
          </section>
        </main>
      ) : (
        <main className="mx-auto max-w-[1200px] px-6 py-8 lg:py-10">
          {loadingWorkspace && !wallet ? (
            <div className="space-y-4">
              <div className="h-44 animate-pulse border border-[#E2E8F0] bg-white p-6" />
              <div className="h-64 animate-pulse border border-[#E2E8F0] bg-white p-6" />
            </div>
          ) : wallet ? (
            <>
              {activeTab === 'summary' && (
                <SummaryView
                  wallet={wallet}
                  paymentMethods={paymentMethods}
                  transactions={transactions}
                  requests={requests}
                  incomingTransfers={incomingTransfers}
                  onNavigate={(t) => navigateTab(t)}
                  onQuickSend={handleQuickSend}
                  onSelectMode={(m) => setSendMode(m)}
                  onSettleRequest={(req, action) =>
                    settleMoneyRequest({
                      uid: user.uid,
                      request: req,
                      action,
                      currentBalanceCents: wallet.balanceCents,
                    })
                  }
                  onClaimTransfer={(tr) => claimIncomingTransfer(user.uid, tr)}
                />
              )}

              {activeTab === 'send' && (
                <SendRequestView
                  wallet={wallet}
                  paymentMethods={paymentMethods}
                  incomingTransfers={incomingTransfers}
                  mode={sendMode}
                  onModeChange={setSendMode}
                  prefilledContact={prefilledContact}
                  prefilledPayLink={prefilledPayLink}
                  onClearPrefill={() => {
                    setPrefilledContact(null);
                    setPrefilledPayLink(null);
                  }}
                  onLookupRecipient={lookupRecipient}
                  onSendMoney={(params) =>
                    sendMoney({
                      uid: user.uid,
                      senderName: wallet.displayName,
                      senderHandle: wallet.handle,
                      currentBalanceCents: wallet.balanceCents,
                      ...params,
                    })
                  }
                  onRequestMoney={(params) =>
                    createMoneyRequest({
                      uid: user.uid,
                      senderName: wallet.displayName,
                      senderHandle: wallet.handle,
                      ...params,
                    })
                  }
                  onClaimTransfer={(tr) => claimIncomingTransfer(user.uid, tr)}
                  onDeclineTransfer={declineIncomingTransfer}
                  onGoToWallet={() => navigateTab('wallet')}
                />
              )}

              {activeTab === 'wallet' && (
                <WalletView
                  wallet={wallet}
                  paymentMethods={paymentMethods}
                  onTransferBalance={(params) =>
                    transferBalance({
                      uid: user.uid,
                      currentBalanceCents: wallet.balanceCents,
                      ...params,
                    })
                  }
                  onAddMethod={(params: {
                    kind: PaymentMethodKind;
                    brand: string;
                    institution: string;
                    cardholderName: string;
                    last4: string;
                    expiry: string;
                    billingZip: string;
                    isPrimary: boolean;
                  }) =>
                    addPaymentMethod({
                      uid: user.uid,
                      existingMethodIds: paymentMethods.map((m) => m.id),
                      ...params,
                    })
                  }
                  onSetPrimary={(methodId) =>
                    setPrimaryPaymentMethod(
                      user.uid,
                      methodId,
                      paymentMethods.map((m) => m.id)
                    )
                  }
                  onDeleteMethod={(methodId) => removePaymentMethod(user.uid, methodId)}
                  onChangeCurrency={(currency: CurrencyCode) =>
                    updateCurrencyPreference(user.uid, currency)
                  }
                />
              )}

              {activeTab === 'activity' && (
                <ActivityView transactions={transactions} currency={wallet.currency} />
              )}

              {activeTab === 'requests' && (
                <RequestsView
                  requests={requests}
                  incomingPeerRequests={incomingPeerRequests}
                  paymentMethods={paymentMethods}
                  balanceCents={wallet.balanceCents}
                  currency={wallet.currency}
                  onSettleRequest={(req, action, funding) =>
                    settleMoneyRequest({
                      uid: user.uid,
                      request: req,
                      action,
                      currentBalanceCents: wallet.balanceCents,
                      payFromBalance: funding?.payFromBalance ?? true,
                      fundingSource: funding?.fundingSource ?? 'PayFlow Balance',
                    })
                  }
                  onPayPeerRequest={(peerReq, funding) =>
                    payIncomingPeerRequest({
                      uid: user.uid,
                      payerName: wallet.displayName,
                      payerHandle: wallet.handle,
                      peerRequest: peerReq,
                      currentBalanceCents: wallet.balanceCents,
                      payFromBalance: funding?.payFromBalance ?? true,
                      fundingSource: funding?.fundingSource ?? 'PayFlow Balance',
                    })
                  }
                  onDeclinePeerRequest={declineIncomingTransfer}
                  onCreateNew={() => {
                    setSendMode('request');
                    navigateTab('send');
                  }}
                />
              )}
            </>
          ) : (
            <div className="mx-auto max-w-lg border border-[#E2E8F0] bg-white p-8">
              <h1 className="font-display text-xl font-bold text-[#0F172A]">
                Could not load your wallet
              </h1>
              <p className="mt-2 text-sm text-[#475569]">
                {authError
                  ? formatActionError(authError, 'We could not finish setting up your PayFlow account yet.')
                  : 'We could not finish setting up your PayFlow account yet.'}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={async () => {
                    if (!auth.currentUser) return;
                    setAuthError(null);
                    setLoadingWorkspace(true);
                    try {
                      await ensureWalletInitialized(auth.currentUser);
                    } catch (err) {
                      setAuthError(
                        err instanceof Error ? err.message : 'Unable to initialize wallet.'
                      );
                    } finally {
                      setLoadingWorkspace(false);
                    }
                  }}
                  className="min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0070BA]"
                >
                  Retry Wallet Setup
                </button>
                <button
                  type="button"
                  onClick={() => signOutAccount()}
                  className="min-h-[40px] border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#475569] hover:text-[#DC2626]"
                >
                  Sign Out
                </button>
              </div>
            </div>
          )}
        </main>
      )}

      <footer className="mt-16 border-t border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-[#64748B]">
          <span className="font-display font-semibold text-[#003087]">PayFlow</span>
          <span>Tokenized card & bank linking, live P2P transfers, and verified ledger history.</span>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <PayFlowShell />
    </ErrorBoundary>
  );
}
