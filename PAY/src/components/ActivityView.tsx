import React, { useMemo, useState } from 'react';
import { Download, Search, X } from 'lucide-react';
import {
  CurrencyCode,
  TransactionRecord,
  formatCents,
  formatTimestamp,
} from '../types/wallet';

interface ActivityViewProps {
  transactions: TransactionRecord[];
  currency: CurrencyCode;
}

type FilterType = 'all' | 'sent' | 'received' | 'bank';

export const ActivityView: React.FC<ActivityViewProps> = ({ transactions, currency }) => {
  const [filter, setFilter] = useState<FilterType>('all');
  const [search, setSearch] = useState('');
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      const matchesTab =
        filter === 'all' ||
        (filter === 'sent' && tx.direction === 'sent') ||
        (filter === 'received' && tx.direction === 'received') ||
        (filter === 'bank' && (tx.direction === 'deposit' || tx.direction === 'withdrawal'));
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        tx.counterpartyName.toLowerCase().includes(q) ||
        tx.counterpartyHandle.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q) ||
        tx.id.toLowerCase().includes(q)
      );
    });
  }, [transactions, filter, search]);

  const activeTx = useMemo(() => {
    return filtered.find((t) => t.id === selectedTxId) || filtered[0] || null;
  }, [filtered, selectedTxId]);

  const handleDownloadCsv = () => {
    const header = ['Date', 'Reference', 'Counterparty', 'Handle', 'Direction', 'Status', 'Amount', 'Fee', 'Note'];
    const rows = filtered.map((tx) => [
      formatTimestamp(tx.createdAt),
      tx.id,
      `"${tx.counterpartyName.replace(/"/g, '""')}"`,
      tx.counterpartyHandle,
      tx.direction,
      tx.status,
      (tx.amountCents / 100).toFixed(2),
      (tx.feeCents / 100).toFixed(2),
      `"${tx.note.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'payflow-activity.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="border border-[#E2E8F0] bg-white p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="font-display text-xl font-bold text-[#0F172A]">
              Activity Ledger
            </h1>
            <p className="text-xs text-[#475569]">
              Verified record of transfers, merchant payments, and bank settlements
            </p>
          </div>
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex min-h-[40px] items-center gap-2 self-start border border-[#CBD5E1] bg-white px-4 py-2 text-xs font-semibold text-[#0F172A] whitespace-nowrap transition-colors hover:border-[#003087] hover:text-[#003087] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download CSV
          </button>
        </div>

        <div className="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            aria-label="Filter transactions"
            className="flex flex-wrap items-center gap-1 border border-[#E2E8F0] bg-[#F1F5F9] p-1"
          >
            {(
              [
                { id: 'all', label: 'All Activity' },
                { id: 'sent', label: 'Money Out' },
                { id: 'received', label: 'Money In' },
                { id: 'bank', label: 'Bank Transfers' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={filter === tab.id}
                onClick={() => setFilter(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  filter === tab.id
                    ? 'bg-white text-[#003087] shadow-xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-80">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person, note, or reference..."
              aria-label="Search transactions"
              className="min-h-[40px] w-full border border-[#CBD5E1] bg-white py-2 pr-8 pl-9 text-sm text-[#0F172A] focus-visible:border-[#0070BA] focus-visible:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear filter"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#0F172A]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Ledger Table + Receipt Detail Split */}
      {filtered.length === 0 ? (
        <div className="border border-[#E2E8F0] bg-white p-12 text-center">
          <p className="text-sm font-semibold text-[#0F172A]">No matching transactions</p>
          <p className="mt-1 text-xs text-[#475569]">
            Adjust your filter or clear the search query to see your complete payment history.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setSearch('');
            }}
            className="mt-4 min-h-[40px] bg-[#003087] px-4 py-2 text-xs font-medium text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="overflow-x-auto border border-[#E2E8F0] bg-white lg:col-span-8">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs uppercase tracking-wider text-[#475569]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Counterparty</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filtered.map((tx) => {
                  const isCredit = tx.direction === 'received' || tx.direction === 'deposit';
                  const isSelected = activeTx?.id === tx.id;
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTxId(tx.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#EFF6FF]/70' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="px-4 py-3 font-mono text-xs text-[#475569] tabular-nums whitespace-nowrap">
                        {formatTimestamp(tx.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#0F172A]">{tx.counterpartyName}</p>
                        <p className="text-xs text-[#64748B] truncate max-w-[200px]">
                          {tx.note || tx.counterpartyHandle}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs capitalize text-[#475569] whitespace-nowrap">
                        {tx.direction}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium capitalize whitespace-nowrap">
                        <span
                          className={
                            tx.status === 'completed'
                              ? 'text-[#16A34A]'
                              : tx.status === 'pending'
                                ? 'text-[#D97706]'
                                : 'text-[#DC2626]'
                          }
                        >
                          {tx.status}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
                          isCredit ? 'text-[#16A34A]' : 'text-[#0F172A]'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {formatCents(tx.amountCents, currency)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Selected Receipt Inspector */}
          {activeTx && (
            <aside className="border border-[#E2E8F0] bg-white p-6 lg:col-span-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#475569]">
                Transaction Receipt
              </p>
              <p className="mt-2 font-mono text-3xl font-semibold text-[#0F172A] tabular-nums">
                {activeTx.direction === 'received' || activeTx.direction === 'deposit' ? '+' : '-'}
                {formatCents(activeTx.amountCents, currency)}
              </p>
              <p className="mt-1 text-sm font-medium text-[#0F172A]">
                {activeTx.counterpartyName}
              </p>
              <p className="text-xs text-[#64748B]">{activeTx.counterpartyHandle}</p>

              <dl className="mt-6 divide-y divide-[#E2E8F0] border-t border-[#E2E8F0] text-xs">
                <div className="flex justify-between py-3">
                  <dt className="text-[#475569]">Reference ID</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">{activeTx.id}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-[#475569]">Date</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">
                    {formatTimestamp(activeTx.createdAt)}
                  </dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-[#475569]">Status</dt>
                  <dd className="font-medium capitalize text-[#0F172A]">{activeTx.status}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-[#475569]">Funding Source</dt>
                  <dd className="text-right text-[#0F172A]">{activeTx.fundingSource}</dd>
                </div>
                <div className="flex justify-between py-3">
                  <dt className="text-[#475569]">Fee</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">
                    {formatCents(activeTx.feeCents, currency)}
                  </dd>
                </div>
                <div className="py-3">
                  <dt className="text-[#475569]">Memo</dt>
                  <dd className="mt-1 text-sm text-[#0F172A]">
                    {activeTx.note || 'No memo attached'}
                  </dd>
                </div>
              </dl>
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
