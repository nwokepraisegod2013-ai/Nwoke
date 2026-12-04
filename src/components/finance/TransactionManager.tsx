"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FinanceWorkspaceSelector from "@/components/finance/FinanceWorkspaceSelector";
import {
  ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight,
  Edit3, Plus, RefreshCw, Search, Trash2, Wallet,
} from "lucide-react";

type Transaction = {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: string;
  currency: string;
  description: string;
  reference: string | null;
  occurredAt: string;
  account?: { id: string; name: string; type: string } | null;
  category?: { id: string; name: string; color: string; type: string } | null;
  workspace?: { id: string; name: string } | null;
  note?: { id: string; title: string } | null;
  attachmentUrl?: string | null;
};

type Account = { id: string; name: string; currency: string };
type Category = { id: string; name: string; type: "INCOME" | "EXPENSE" };
type WorkspaceRole = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";

function formatMoney(value: string, currency: string) {
  const safeValue = /^-?\d+(?:\.\d+)?$/.test(value) ? value : "0";

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency", currency, maximumFractionDigits: 2,
    }).format(safeValue as unknown as number);
  } catch {
    return `${currency} ${safeValue}`;
  }
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric", month: "short", year: "numeric",
  });
}

export default function TransactionManager() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [type, setType] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceRole, setWorkspaceRole] = useState<WorkspaceRole | null>(null);
  const [workspaceInitialized, setWorkspaceInitialized] = useState(false);

  const canManage = !workspaceId ||
    workspaceRole === "OWNER" ||
    workspaceRole === "ADMIN";

  const financeHref = (path: string) =>
    workspaceId
      ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}`
      : path;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({ page: String(page), limit: "25" });
      if (workspaceId) params.set("workspaceId", workspaceId);
      if (type) params.set("type", type);
      if (accountId) params.set("accountId", accountId);
      if (categoryId) params.set("categoryId", categoryId);
      if (search.trim()) params.set("search", search.trim());
      if (from) params.set("from", `${from}T00:00:00.000Z`);
      if (to) params.set("to", `${to}T23:59:59.999Z`);

      const response = await fetch(`/api/finance/transactions?${params}`, {
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load transactions.");

      setTransactions(result.transactions || []);
      setTotal(result.pagination?.total || 0);
      setTotalPages(Math.max(1, result.pagination?.totalPages || 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load transactions.");
    } finally {
      setLoading(false);
    }
  }, [page, type, accountId, categoryId, from, to, search, workspaceId]);

  useEffect(() => {
    const initialWorkspaceId = new URLSearchParams(
      window.location.search
    ).get("workspaceId");

    if (initialWorkspaceId) setWorkspaceId(initialWorkspaceId);
    setWorkspaceInitialized(true);
  }, []);

  useEffect(() => {
    if (workspaceInitialized) void load();
  }, [load, refreshKey, workspaceInitialized]);

  useEffect(() => {
    if (!workspaceInitialized) return;

    let active = true;
    const query = workspaceId
      ? `?workspaceId=${encodeURIComponent(workspaceId)}`
      : "";

    Promise.all([
      fetch(`/api/finance/accounts${query}`, { cache: "no-store" }).then((r) => r.json()),
      fetch(`/api/finance/categories${query}`, { cache: "no-store" }).then((r) => r.json()),
    ]).then(([a, c]) => {
      if (!active) return;
      setAccounts((a.accounts || []).filter((item: Account & { isArchived?: boolean }) => !item.isArchived));
      setCategories(c.categories || []);
    }).catch(() => {
      if (active) setError("Some filter options could not be loaded.");
    });

    return () => { active = false; };
  }, [workspaceId, workspaceInitialized]);
  const visible = transactions;

  async function deleteTransaction(id: string, description: string) {
    if (!window.confirm(`Delete "${description}"? This action cannot be undone.`)) return;
    setDeleting(id);
    setError("");
    try {
      const response = await fetch(`/api/finance/transactions/${id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete transaction.");
      setRefreshKey((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete transaction.");
    } finally {
      setDeleting("");
    }
  }

  function resetFilters() {
    setType("");
    setAccountId("");
    setCategoryId("");
    setFrom("");
    setTo("");
    setSearch("");
    setPage(1);
  }

  return (
    <div className="finance-page">
      <div className="finance-header">
        <div>
          <div className="finance-eyebrow">MONEY MANAGEMENT</div>
          <h1>Transactions</h1>
          <p>Record, review, and manage your income and expenses.</p>
        </div>
        <div className="finance-header-actions">
          <button className="finance-secondary-button" type="button" onClick={() => setRefreshKey((v) => v + 1)} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
          {canManage && <Link className="finance-primary-button" href={financeHref("/workspace/finance/transactions/new")}>
            <Plus size={16} /> Record transaction
          </Link>}
        </div>
      </div>

      <div className="finance-toolbar finance-transaction-filters">
        <FinanceWorkspaceSelector
          value={workspaceId}
          onChange={(nextWorkspaceId) => {
            setWorkspaceId(nextWorkspaceId);
            setWorkspaceRole(null);
            setPage(1);
            setAccountId("");
            setCategoryId("");
          }}
          onRoleChange={setWorkspaceRole}
        />
        <label>
          <span>Search all transactions</span>
          <div className="finance-search-field"><Search size={16} /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Description, reference, account, category..." /></div>
        </label>
        <label><span>Type</span><select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option></select></label>
        <label><span>Account</span><select value={accountId} onChange={(e) => { setAccountId(e.target.value); setPage(1); }}><option value="">All accounts</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label><span>Category</span><select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); setPage(1); }}><option value="">All categories</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.type.toLowerCase()})</option>)}</select></label>
        <label><span>From</span><input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></label>
        <label><span>To</span><input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></label>
        <button className="finance-secondary-button" type="button" onClick={resetFilters}>Clear filters</button>
      </div>

      {error && <div className="finance-error" role="alert">{error}<button type="button" onClick={() => setRefreshKey((v) => v + 1)}>Retry</button></div>}

      <section className="finance-section">
        <div className="finance-section-heading">
          <div><h2>All transactions</h2><p>{total.toLocaleString()} records · 25 per page</p></div>
          <span className="finance-live-label">Your recorded data</span>
        </div>

        {loading ? (
          <div className="finance-loading"><RefreshCw size={22} className="finance-spin" /> Loading transactions...</div>
        ) : visible.length > 0 ? (
          <>
            <div className="finance-table-wrap">
              <table className="finance-table">
                <thead><tr><th>Transaction</th><th>Category</th><th>Account</th><th>Date</th><th className="align-right">Amount</th><th>Actions</th></tr></thead>
                <tbody>
                  {visible.map((item) => (
                    <tr key={item.id}>
                      <td><div className="finance-transaction-name"><span className={`finance-transaction-icon ${item.type.toLowerCase()}`}>{item.type === "INCOME" ? <ArrowDownRight size={17} /> : <ArrowUpRight size={17} />}</span><div><strong>{item.description}</strong><small>{[item.reference, item.workspace?.name, item.note?.title].filter(Boolean).join(" · ") || "Personal finance"}</small></div></div></td>
                      <td>{item.category?.name || "Uncategorised"}</td>
                      <td>{item.account?.name || "—"}</td>
                      <td>{formatDate(item.occurredAt)}</td>
                      <td className={`align-right finance-transaction-amount ${item.type.toLowerCase()}`}>{item.type === "INCOME" ? "+" : "−"}{formatMoney(item.amount, item.currency)}</td>
                      <td><div className="finance-row-actions">{item.attachmentUrl && <a href={item.attachmentUrl} target="_blank" rel="noopener noreferrer" title="Open receipt or invoice" aria-label={`Open receipt for ${item.description}`}><Wallet size={16} /></a>}{canManage ? <><Link aria-label={`Edit ${item.description}`} title="Edit transaction" href={financeHref(`/workspace/finance/transactions/${item.id}/edit`)}><Edit3 size={16} /></Link><button type="button" title="Delete transaction" aria-label={`Delete ${item.description}`} disabled={deleting === item.id} onClick={() => void deleteTransaction(item.id, item.description)}><Trash2 size={16} /></button></> : <span className="finance-live-label">View only</span>}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="finance-pagination">
              <span>Page {page} of {totalPages}</span>
              <div><button type="button" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={16} /> Previous</button><button type="button" disabled={page >= totalPages || loading} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next <ChevronRight size={16} /></button></div>
            </div>

          </>
        ) : (
          <div className="finance-empty">
            <div className="finance-empty-icon"><Wallet size={25} /></div>
            <h2>{total === 0 ? "No transactions yet" : "No matching transactions"}</h2>
            <p>{total === 0 ? "Record your first income or expense to start tracking your finances." : "Try changing your search or filters."}</p>
            {total === 0 ? (canManage ? <Link href={financeHref("/workspace/finance/transactions/new")}><Plus size={16} /> Record transaction</Link> : null) : <button className="finance-secondary-button" type="button" onClick={resetFilters}>Clear filters</button>}
          </div>
        )}
      </section>
      <div className="finance-bottom-actions"><Link href={financeHref("/workspace/finance")}><Wallet size={16} /> Finance overview</Link><Link href={financeHref("/workspace/finance/accounts")}><Wallet size={16} /> Manage accounts</Link></div>
    </div>
  );
}