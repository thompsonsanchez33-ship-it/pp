import React, { useCallback, useEffect, useState } from 'react';
import { LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import {
  WorkspaceSnapshot,
  addPaymentMethod,
  claimIncomingTransfer,
  createMoneyRequest,
  declineIncomingTransfer,
  fetchWorkspace,
  lookupRecipient,
  payIncomingPeerRequest,
  removePaymentMethod,
  sendMoney,
  setPrimaryPaymentMethod,
  settleMoneyRequest,
  signOutAccount,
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

type AppTab = 'summary' | 'send' | 'wallet' | 'activity' | 'requests';

const NAV_TABS: { id: AppTab; label: string }[] = [
  { id: 'summary', label: 'Summary' },
  { id: 'send', label: 'Send & Request' },
  { id: 'wallet', label: 'Wallet' },
  { id: 'activity', label: 'Activity' },
  { id: 'requests', label: 'Requests' },
];

function PayFlowShell() {
  const [authMode, setAuthMode] = useState<'signup' | 'signin'>('signup');
  const [authError, setAuthError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<UserWallet | null>(null);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [requests, setRequests] = useState<MoneyRequestRecord[]>([]);
  const [incomingTransfers, setIncomingTransfers] = useState<PeerTransferRecord[]>([]);

  const [activeTab, setActiveTab] = useState<AppTab>('summary');
  const [sendMode, setSendMode] = useState<'send' | 'request' | 'receive'>('send');
  const [prefilledContact, setPrefilledContact] = useState<QuickContact | null>(null);
  const [prefilledPayLink, setPrefilledPayLink] = useState<{
    handle: string;
    amount: string;
  } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [heroBroken, setHeroBroken] = useState(false);

  const applyWorkspace = useCallback((snap: WorkspaceSnapshot) => {
    setWallet(snap.wallet);
    setPaymentMethods(snap.paymentMethods);
    setTransactions(snap.transactions);
    setRequests(snap.requests);
    setIncomingTransfers(snap.incomingTransfers);
  }, []);

  const clearWorkspace = useCallback(() => {
    setWallet(null);
    setPaymentMethods([]);
    setTransactions([]);
    setRequests([]);
    setIncomingTransfers([]);
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payHandle = params.get('pay');
    const payAmount = params.get('amount') || '25.00';
    if (payHandle) {
      setPrefilledPayLink({ handle: payHandle, amount: payAmount });
      setSendMode('send');
      setActiveTab('send');
    }
  }, []);

  // Refresh incoming transfers & workspace periodically while signed in
  const signedInUid = wallet?.uid;
  useEffect(() => {
    if (!signedInUid) return;
    const intervalId = window.setInterval(() => {
      fetchWorkspace()
        .then(applyWorkspace)
        .catch(() => {
          // Ignore transient polling failures
        });
    }, 8000);
    return () => window.clearInterval(intervalId);
  }, [signedInUid, applyWorkspace]);

  const handleSignOut = async () => {
    await signOutAccount();
    clearWorkspace();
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

          {wallet ? (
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
            {wallet ? (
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
            ) : (
              <button
                type="button"
                onClick={() => scrollToAuth('signup')}
                className="min-h-[38px] bg-white px-4 py-1.5 text-xs font-semibold text-[#003087] whitespace-nowrap shrink-0 transition-colors hover:bg-[#EFF6FF]"
              >
                Sign Up
              </button>
            )}

            {wallet && (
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

        {wallet && mobileMenuOpen && (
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
      {wallet && (
        <div className="border-b border-[#E2E8F0] bg-white">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-4 px-6 py-2.5 text-xs text-[#475569]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#0F172A]">{wallet.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{wallet.email}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-[#003087]">{wallet.handle}</span>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#DC2626]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Sign Out
            </button>
          </div>
        </div>
      )}

      {!wallet ? (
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
                    Sign up in seconds with your Gmail, Googlemail, or any email to claim your PayFlow @handle, link credit or debit cards and checking accounts, and transfer funds live between members.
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
                  onAuthenticated={applyWorkspace}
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
                  Send funds directly to any PayFlow member by email, @handle, or payment link and accept incoming transfers into your balance in real time.
                </p>
              </div>
              <div id="protection" className="border border-[#E2E8F0] bg-white p-7">
                <p className="font-mono text-xs font-semibold text-[#0070BA]">02. CARD & BANK LINKING</p>
                <h2 className="mt-2 font-display text-xl font-bold text-[#0F172A]">
                  Tokenized Real Cards
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                  Link Visa, Mastercard, American Express, and Discover credit or debit cards with Luhn checksum validation and 9-digit ABA bank routing verification.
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
              onSettleRequest={async (req, action) => {
                const snap = await settleMoneyRequest({
                  requestId: req.id,
                  action,
                });
                applyWorkspace(snap);
              }}
              onClaimTransfer={async (tr) => {
                const snap = await claimIncomingTransfer(tr.id);
                applyWorkspace(snap);
              }}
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
              onSendMoney={async (params) => {
                const snap = await sendMoney(params);
                applyWorkspace(snap);
                return { txId: snap.txId, deliveredToMember: snap.deliveredToMember };
              }}
              onRequestMoney={async (params) => {
                const snap = await createMoneyRequest(params);
                applyWorkspace(snap);
                return { reqId: snap.reqId, sentToMember: snap.sentToMember };
              }}
              onClaimTransfer={async (tr) => {
                const snap = await claimIncomingTransfer(tr.id);
                applyWorkspace(snap);
              }}
              onDeclineTransfer={async (transferId) => {
                const snap = await declineIncomingTransfer(transferId);
                applyWorkspace(snap);
              }}
              onGoToWallet={() => navigateTab('wallet')}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletView
              wallet={wallet}
              paymentMethods={paymentMethods}
              onTransferBalance={async (params) => {
                const snap = await transferBalance(params);
                applyWorkspace(snap);
              }}
              onAddMethod={async (params: {
                kind: PaymentMethodKind;
                brand: string;
                institution: string;
                cardholderName: string;
                last4: string;
                expiry: string;
                billingZip: string;
                isPrimary: boolean;
              }) => {
                const snap = await addPaymentMethod(params);
                applyWorkspace(snap);
              }}
              onSetPrimary={async (methodId) => {
                const snap = await setPrimaryPaymentMethod(methodId);
                applyWorkspace(snap);
              }}
              onDeleteMethod={async (methodId) => {
                const snap = await removePaymentMethod(methodId);
                applyWorkspace(snap);
              }}
              onChangeCurrency={async (currency: CurrencyCode) => {
                const snap = await updateCurrencyPreference(currency);
                applyWorkspace(snap);
              }}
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
              onSettleRequest={async (req, action, funding) => {
                const snap = await settleMoneyRequest({
                  requestId: req.id,
                  action,
                  payFromBalance: funding?.payFromBalance ?? true,
                  fundingSource: funding?.fundingSource ?? 'PayFlow Balance',
                });
                applyWorkspace(snap);
              }}
              onPayPeerRequest={async (peerReq, funding) => {
                const snap = await payIncomingPeerRequest({
                  peerRequestId: peerReq.id,
                  payFromBalance: funding?.payFromBalance ?? true,
                  fundingSource: funding?.fundingSource ?? 'PayFlow Balance',
                });
                applyWorkspace(snap);
              }}
              onDeclinePeerRequest={async (transferId) => {
                const snap = await declineIncomingTransfer(transferId);
                applyWorkspace(snap);
              }}
              onCreateNew={() => {
                setSendMode('request');
                navigateTab('send');
              }}
            />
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
