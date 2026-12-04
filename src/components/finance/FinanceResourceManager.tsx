"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FinanceWorkspaceSelector from "@/components/finance/FinanceWorkspaceSelector";
import { ArrowLeft, Plus, RefreshCw, Pencil, Trash2, Archive, ArchiveRestore, Wallet, Tags, PiggyBank } from "lucide-react";

type Resource = "accounts" | "categories" | "budgets";
type WorkspaceRole = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
type Item = {
  id: string;
  name: string;
  type?: string;
  currency?: string;
  openingBalance?: string;
  balance?: string;
  description?: string | null;
  isArchived?: boolean;
  color?: string;
  _count?: { transactions: number; budgets: number };
  amount?: string;
  spent?: string;
  remaining?: string;
  utilizationPercentage?: string;
  isOverBudget?: boolean;
  startDate?: string;
  endDate?: string;
  category?: { name: string; color: string } | null;
  workspace?: { name: string } | null;
};

const titles: Record<Resource, string> = {
  accounts: "Accounts",
  categories: "Categories",
  budgets: "Budgets",
};

const descriptions: Record<Resource, string> = {
  accounts: "Manage the places where you keep and move your money.",
  categories: "Organise income and expenses with consistent categories.",
  budgets: "Set spending limits and monitor your financial targets.",
};

function money(value: string | undefined, currency = "NGN") {
  const rawValue = value ?? "0";
  const safeValue = /^-?\d+(?:\.\d+)?$/.test(rawValue) ? rawValue : "0";

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency", currency, maximumFractionDigits: 2,
    }).format(safeValue as unknown as number);
  } catch {
    return `${currency} ${safeValue}`;
  }
}

function dateValue(value?: string) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

export default function FinanceResourceManager({ resource }: { resource: Resource }) {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<Item | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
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
      const query = workspaceId
        ? `?workspaceId=${encodeURIComponent(workspaceId)}`
        : "";
      const response = await fetch(`/api/finance/${resource}${query}`, { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load records.");
      setItems(result[resource] || []);

      if (resource === "budgets") {
        const categoryResponse = await fetch(`/api/finance/categories${query}`, { cache: "no-store" });
        const categoryResult = await categoryResponse.json();
        if (categoryResponse.ok) {
          setCategories((categoryResult.categories || []).filter((c: Item) => c.type === "EXPENSE"));
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load records.");
    } finally {
      setLoading(false);
    }
  }, [resource, workspaceId]);

  useEffect(() => {
    const initialWorkspaceId = new URLSearchParams(
      window.location.search
    ).get("workspaceId");

    if (initialWorkspaceId) setWorkspaceId(initialWorkspaceId);
    setWorkspaceInitialized(true);
  }, []);

  useEffect(() => {
    if (workspaceInitialized) void load();
  }, [load, workspaceInitialized]);

  function startCreate() {
    setEditing(null);
    setForm(resource === "accounts"
      ? { name: "", type: "CASH", currency: "NGN", openingBalance: "0", description: "" }
      : resource === "categories"
      ? { name: "", type: "EXPENSE", color: "#3157D5" }
      : { name: "", amount: "", currency: "NGN", startDate: new Date().toISOString().slice(0, 10), endDate: new Date().toISOString().slice(0, 10), categoryId: "" }
    );
    setShowForm(true);
    setError("");
    setNotice("");
  }

  function startEdit(item: Item) {
    setEditing(item);
    setForm(resource === "accounts"
      ? { name: item.name, type: item.type || "CASH", description: item.description || "" }
      : resource === "categories"
      ? { name: item.name, color: item.color || "#3157D5" }
      : {
          name: item.name,
          amount: item.amount || "",
          currency: item.currency || "NGN",
          startDate: dateValue(item.startDate),
          endDate: dateValue(item.endDate),
          categoryId: (item as Item & { categoryId?: string }).categoryId || "",
        }
    );
    setShowForm(true);
    setError("");
    setNotice("");
  }

  function updateField(key: string, value: string) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) {
      setError("You do not have permission to manage this business finance record.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");

    const payload: Record<string, unknown> = { ...form };
    if (!editing && workspaceId) payload.workspaceId = workspaceId;

    if (resource === "accounts" && editing) {
      delete payload.currency;
      delete payload.openingBalance;
    }
    if (resource === "categories" && !editing) {
      payload.type = form.type;
    }
    if (resource === "budgets") {
      payload.categoryId = form.categoryId || null;
      payload.startDate = `${form.startDate}T00:00:00.000Z`;
      payload.endDate = `${form.endDate}T23:59:59.999Z`;
    }

    try {
      const response = await fetch(
        editing ? `/api/finance/${resource}/${editing.id}` : `/api/finance/${resource}`,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save this record.");

      setShowForm(false);
      setEditing(null);
      setNotice(editing ? "Changes saved successfully." : "Record created successfully.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save this record.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: Item) {
    if (!canManage) {
      setError("You do not have permission to delete business finance records.");
      return;
    }
    const message = resource === "accounts"
      ? `Delete "${item.name}"? Accounts with transaction history cannot be deleted.`
      : resource === "categories"
      ? `Delete "${item.name}"? Categories linked to transactions or budgets cannot be deleted.`
      : `Delete budget "${item.name}"?`;

    if (!window.confirm(message)) return;
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/finance/${resource}/${item.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete record.");
      setNotice("Record deleted.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to delete record.");
    }
  }

  async function toggleArchive(item: Item) {
    if (!canManage) {
      setError("You do not have permission to archive business accounts.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/finance/accounts/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isArchived: !item.isArchived }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to change account status.");
      setNotice(item.isArchived ? "Account restored." : "Account archived.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to change account status.");
    }
  }

  const visibleItems = resource === "accounts" && !includeArchived
    ? items.filter((item) => !item.isArchived)
    : items;

  const Icon = resource === "accounts" ? Wallet : resource === "categories" ? Tags : PiggyBank;

  return (
    <div className="finance-page">
      <div className="finance-header">
        <div>
          <div className="finance-eyebrow">MONEY MANAGEMENT</div>
          <h1>{titles[resource]}</h1>
          <p>{descriptions[resource]}</p>
        </div>
        <div className="finance-header-actions">
          <button className="finance-secondary-button" onClick={() => void load()} disabled={loading} type="button">
            <RefreshCw size={16} /> Refresh
          </button>
          {canManage && <button className="finance-primary-button" onClick={startCreate} type="button">
            <Plus size={16} /> Add {resource === "accounts" ? "account" : resource === "categories" ? "category" : "budget"}
          </button>}
        </div>
      </div>

      <div className="finance-resource-toolbar">
        <FinanceWorkspaceSelector
          value={workspaceId}
          onChange={(nextWorkspaceId) => {
            setWorkspaceId(nextWorkspaceId);
            setWorkspaceRole(null);
            setShowForm(false);
            setEditing(null);
            setForm({});
          }}
          onRoleChange={setWorkspaceRole}
        />
      </div>

      <nav className="finance-resource-nav">
        <Link className={resource === "accounts" ? "selected" : ""} href={financeHref("/workspace/finance/accounts")}>Accounts</Link>
        <Link className={resource === "categories" ? "selected" : ""} href={financeHref("/workspace/finance/categories")}>Categories</Link>
        <Link className={resource === "budgets" ? "selected" : ""} href={financeHref("/workspace/finance/budgets")}>Budgets</Link>
        <Link href={financeHref("/workspace/finance/reports")}>Reports</Link>
        <Link href={financeHref("/workspace/finance/transactions")}>Transactions</Link>
        <Link href={financeHref("/workspace/finance")}>Overview</Link>
      </nav>

      {error && <div className="finance-error" role="alert">{error}</div>}
      {notice && <div className="finance-resource-notice" role="status">{notice}</div>}

      {resource === "accounts" && (
        <div className="finance-resource-toolbar">
          <label><input type="checkbox" checked={includeArchived} onChange={(e) => setIncludeArchived(e.target.checked)} /> Include archived accounts</label>
          <span>{visibleItems.length} account{visibleItems.length === 1 ? "" : "s"}</span>
        </div>
      )}

      {showForm && canManage && (
        <form className="finance-form-card finance-resource-form" onSubmit={save}>
          <div className="finance-section-heading">
            <div>
              <h2>{editing ? "Edit" : "Create"} {resource === "accounts" ? "account" : resource === "categories" ? "category" : "budget"}</h2>
              <p>Enter the details below. Changes are saved to your account.</p>
            </div>
            <button type="button" className="finance-secondary-button" onClick={() => setShowForm(false)}>Cancel</button>
          </div>

          <div className="finance-form-grid">
            <label className="finance-form-field finance-form-wide">
              <span>Name</span>
              <input required minLength={2} maxLength={100} value={form.name || ""} onChange={(e) => updateField("name", e.target.value)} placeholder="Enter a name" />
            </label>

            {resource === "accounts" && (
              <>
                <label className="finance-form-field">
                  <span>Account type</span>
                  <select value={form.type || "CASH"} onChange={(e) => updateField("type", e.target.value)}>
                    <option value="CASH">Cash</option><option value="BANK">Bank</option><option value="MOBILE_WALLET">Mobile wallet</option><option value="OTHER">Other</option>
                  </select>
                </label>
                {!editing && <>
                  <label className="finance-form-field">
                    <span>Currency</span>
                    <select value={form.currency || "NGN"} onChange={(e) => updateField("currency", e.target.value)}>
                      {["NGN", "USD", "GBP", "EUR", "GHS", "KES", "ZAR"].map((c) => <option key={c}>{c}</option>)}
                    </select>
                  </label>
                  <label className="finance-form-field">
                    <span>Opening balance</span>
                    <input required inputMode="decimal" pattern="\\d{1,16}(\\.\\d{1,2})?" value={form.openingBalance || ""} onChange={(e) => updateField("openingBalance", e.target.value)} />
                  </label>
                </>}
                <label className="finance-form-field finance-form-wide">
                  <span>Description (optional)</span>
                  <input maxLength={500} value={form.description || ""} onChange={(e) => updateField("description", e.target.value)} />
                </label>
              </>
            )}

            {resource === "categories" && (
              <>
                {!editing && <label className="finance-form-field">
                  <span>Category type</span>
                  <select value={form.type || "EXPENSE"} onChange={(e) => updateField("type", e.target.value)}>
                    <option value="INCOME">Income</option><option value="EXPENSE">Expense</option>
                  </select>
                </label>}
                <label className="finance-form-field">
                  <span>Category colour</span>
                  <input type="color" value={form.color || "#3157D5"} onChange={(e) => updateField("color", e.target.value)} />
                </label>
              </>
            )}

            {resource === "budgets" && (
              <>
                <label className="finance-form-field">
                  <span>Budget amount</span>
                  <input required inputMode="decimal" pattern="\\d{1,16}(\\.\\d{1,2})?" value={form.amount || ""} onChange={(e) => updateField("amount", e.target.value)} />
                </label>
                <label className="finance-form-field">
                  <span>Currency</span>
                  <select value={form.currency || "NGN"} onChange={(e) => updateField("currency", e.target.value)}>
                    {["NGN", "USD", "GBP", "EUR", "GHS", "KES", "ZAR"].map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
                <label className="finance-form-field">
                  <span>Start date</span>
                  <input required type="date" value={form.startDate || ""} onChange={(e) => updateField("startDate", e.target.value)} />
                </label>
                <label className="finance-form-field">
                  <span>End date</span>
                  <input required type="date" min={form.startDate} value={form.endDate || ""} onChange={(e) => updateField("endDate", e.target.value)} />
                </label>
                <label className="finance-form-field finance-form-wide">
                  <span>Expense category (optional)</span>
                  <select value={form.categoryId || ""} onChange={(e) => updateField("categoryId", e.target.value)}>
                    <option value="">All expense categories</option>
                    {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                  </select>
                </label>
              </>
            )}
          </div>

          <div className="finance-form-footer">
            <button type="button" onClick={() => setShowForm(false)}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? "Saving..." : editing ? "Save changes" : "Create"}</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="finance-loading"><RefreshCw size={22} className="finance-spin" /> Loading {titles[resource].toLowerCase()}...</div>
      ) : visibleItems.length === 0 ? (
        <div className="finance-empty">
          <div className="finance-empty-icon"><Icon size={25} /></div>
          <h2>No {titles[resource].toLowerCase()} yet</h2>
          <p>{resource === "accounts" ? "Create an account to track balances and connect transactions." : resource === "categories" ? "Create categories to organise your income and expenses." : "Create a budget to set a spending target and monitor expenses."}</p>
          {canManage && <button type="button" className="finance-primary-button" onClick={startCreate}><Plus size={16} /> Create {resource.slice(0, -1)}</button>}
        </div>
      ) : (
        <div className="finance-resource-grid">
          {visibleItems.map((item) => {
            const percentage = Math.max(0, Math.min(100, Number(item.utilizationPercentage || 0)));
            return (
              <article className={`finance-resource-card ${item.isArchived ? "archived" : ""}`} key={item.id}>
                <div className="finance-resource-card-top">
                  <div className="finance-resource-card-icon">
                    {resource === "categories"
                      ? <span className="finance-resource-color" style={{ background: item.color || "#3157D5" }} />
                      : <Icon size={19} />}
                  </div>
                  {canManage ? <div className="finance-resource-card-actions">
                    <button type="button" title="Edit" onClick={() => startEdit(item)}><Pencil size={15} /></button>
                    {resource === "accounts" && <button type="button" title={item.isArchived ? "Restore account" : "Archive account"} onClick={() => void toggleArchive(item)}>{item.isArchived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>}
                    <button type="button" title="Delete" onClick={() => void remove(item)}><Trash2 size={15} /></button>
                  </div> : <span className="finance-live-label">View only</span>}
                </div>

                <h3>{item.name}</h3>

                {resource === "accounts" && <>
                  <p className="finance-resource-subtitle">{(item.type || "").replaceAll("_", " ")} · {item.currency}</p>
                  <strong className="finance-resource-value">{money(item.balance, item.currency)}</strong>
                  <p className="finance-resource-muted">Opening balance: {money(item.openingBalance, item.currency)}</p>
                  {item.isArchived && <span className="finance-resource-status">Archived</span>}
                </>}

                {resource === "categories" && <>
                  <p className="finance-resource-subtitle">{item.type === "INCOME" ? "Income category" : "Expense category"}</p>
                  <p className="finance-resource-muted">{item._count?.transactions || 0} transactions · {item._count?.budgets || 0} budgets</p>
                </>}

                {resource === "budgets" && <>
                  <p className="finance-resource-subtitle">{item.category?.name || "General budget"} · {item.currency}</p>
                  <strong className="finance-resource-value">{money(item.spent, item.currency)}</strong>
                  <p className="finance-resource-muted">of {money(item.amount, item.currency)} spent</p>
                  <div className="finance-progress-track"><div className={`finance-progress-fill ${item.isOverBudget ? "over" : ""}`} style={{ width: `${percentage}%` }} /></div>
                  <div className="finance-budget-footer"><span>{item.utilizationPercentage || "0"}% used</span><span>{money(item.remaining, item.currency)} left</span></div>
                  <p className="finance-resource-muted">{dateValue(item.startDate)} – {dateValue(item.endDate)}</p>
                  {item.isOverBudget && <span className="finance-resource-status warning">Over budget</span>}
                </>}
              </article>
            );
          })}
        </div>
      )}

      <div className="finance-bottom-actions">
        <Link href={financeHref("/workspace/finance")}><ArrowLeft size={16} /> Finance overview</Link>
        <Link href={financeHref("/workspace/finance/transactions")}>View transactions</Link>
      </div>
    </div>
  );
}