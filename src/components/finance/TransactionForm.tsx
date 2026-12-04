"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Save, RefreshCw } from "lucide-react";

type Account = {
  id: string;
  name: string;
  currency: string;
  isArchived?: boolean;
};

type Category = {
  id: string;
  name: string;
  type: "INCOME" | "EXPENSE";
};

type Workspace = {
  id: string;
  name: string;
  description?: string | null;
  role: "OWNER" | "ADMIN" | "MANAGER" | "MEMBER";
};

type Note = {
  id: string;
  title: string;
};

type Transaction = {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: string;
  currency: string;
  description: string;
  reference: string | null;
  occurredAt: string;
  accountId: string | null;
  categoryId: string | null;
  workspaceId: string | null;
  noteId: string | null;
  attachmentUrl: string | null;
};

function lagosCalendarDate(value: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
}
export default function TransactionForm({
  transactionId,
}: {
  transactionId?: string;
}) {
  const editing = Boolean(transactionId);

  const [type, setType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("NGN");
  const [description, setDescription] = useState("");
  const [reference, setReference] = useState("");
  const [occurredAt, setOccurredAt] = useState(
    () => lagosCalendarDate()
  );

  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceRole, setWorkspaceRole] = useState<Workspace["role"] | null>(null);
  const [resourceLoading, setResourceLoading] = useState(false);

  const canManage = !workspaceId ||
    workspaceRole === "OWNER" ||
    workspaceRole === "ADMIN";

  const financeHref = (path: string) =>
    workspaceId
      ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}`
      : path;
  const [noteId, setNoteId] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function initialize() {
      setLoading(true);
      setError("");

      try {
        const initialWorkspaceId = new URLSearchParams(
          window.location.search
        ).get("workspaceId") || "";

        const requests = await Promise.all([
          fetch("/api/business", { cache: "no-store" }),
          fetch("/api/notes", { cache: "no-store" }),
          transactionId
            ? fetch(`/api/finance/transactions/${transactionId}`, { cache: "no-store" })
            : Promise.resolve(null),
        ]);

        const [workspaceResponse, noteResponse, transactionResponse] = requests;

        const [workspaceData, noteData] = await Promise.all([
          workspaceResponse.json(),
          noteResponse.json(),
        ]);

        if (!workspaceResponse.ok) {
          throw new Error(workspaceData.error || "Unable to load workspaces.");
        }

        if (!noteResponse.ok) {
          throw new Error(noteData.error || "Unable to load notes.");
        }

        let item: Transaction | null = null;

        if (transactionResponse) {
          const result = await transactionResponse.json();

          if (!transactionResponse.ok) {
            throw new Error(result.error || "Unable to load transaction.");
          }

          item = result.transaction as Transaction;
        }

        if (!active) return;

        const availableWorkspaces: Workspace[] = workspaceData.workspaces || [];
        const selectedWorkspaceId = item
          ? item.workspaceId || ""
          : initialWorkspaceId;

        const selectedWorkspace = availableWorkspaces.find(
          (workspace) => workspace.id === selectedWorkspaceId
        );

        setWorkspaces(availableWorkspaces);
        setNotes(noteData.notes || []);
        setWorkspaceId(selectedWorkspaceId);
        setWorkspaceRole(selectedWorkspace?.role ?? null);

        if (item) {
          setType(item.type);
          setAmount(item.amount);
          setCurrency(item.currency);
          setDescription(item.description);
          setReference(item.reference || "");
          setOccurredAt(lagosCalendarDate(new Date(item.occurredAt)));
          setAccountId(item.accountId || "");
          setCategoryId(item.categoryId || "");
          setNoteId(selectedWorkspaceId ? "" : item.noteId || "");
          setAttachmentUrl(item.attachmentUrl || "");
        } else if (selectedWorkspaceId && !selectedWorkspace) {
          throw new Error("You do not have access to the selected business workspace.");
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to initialize the form."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialize();

    return () => {
      active = false;
    };
  }, [transactionId]);

  useEffect(() => {
    if (loading) return;

    let active = true;

    async function loadScopedResources() {
      setResourceLoading(true);
      setError("");

      try {
        const query = workspaceId
          ? `?workspaceId=${encodeURIComponent(workspaceId)}`
          : "";

        const [accountResponse, categoryResponse] = await Promise.all([
          fetch(`/api/finance/accounts${query}`, { cache: "no-store" }),
          fetch(`/api/finance/categories${query}`, { cache: "no-store" }),
        ]);

        const [accountData, categoryData] = await Promise.all([
          accountResponse.json(),
          categoryResponse.json(),
        ]);

        if (!accountResponse.ok) {
          throw new Error(accountData.error || "Unable to load accounts.");
        }

        if (!categoryResponse.ok) {
          throw new Error(categoryData.error || "Unable to load categories.");
        }

        if (!active) return;

        setAccounts(
          (accountData.accounts || []).filter(
            (account: Account) => !account.isArchived
          )
        );
        setCategories(categoryData.categories || []);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load workspace finance resources."
          );
        }
      } finally {
        if (active) setResourceLoading(false);
      }
    }

    void loadScopedResources();

    return () => {
      active = false;
    };
  }, [workspaceId, loading]);

  const matchingCategories = categories.filter(
    (category) => category.type === type
  );

  const matchingAccounts = accounts.filter(
    (account) => account.currency === currency
  );

  function changeType(value: "INCOME" | "EXPENSE") {
    setType(value);
    setCategoryId("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (!canManage) {
      setError("You do not have permission to manage transactions in this workspace.");
      return;
    }

    if (resourceLoading) {
      setError("Wait for the selected workspace accounts and categories to finish loading.");
      return;
    }

    if (workspaceId && noteId) {
      setError("Business transactions cannot be linked to personal notes.");
      return;
    }

    if (!/^\d{1,16}(\.\d{1,2})?$/.test(amount) || !/[1-9]/.test(amount)) {
      setError(
        "Enter a valid positive amount with no more than two decimal places."
      );
      return;
    }

    if (!description.trim()) {
      setError("Enter a transaction description.");
      return;
    }

    let normalizedAttachment: string | null = null;

    if (attachmentUrl.trim()) {
      try {
        const parsedUrl = new URL(attachmentUrl.trim());

        if (parsedUrl.protocol !== "https:") {
          setError("Receipt and invoice links must use HTTPS.");
          return;
        }

        normalizedAttachment = parsedUrl.toString();
      } catch {
        setError("Enter a valid HTTPS receipt or invoice URL.");
        return;
      }
    }

    setSaving(true);

    try {
      const payload = {
        type,
        amount,
        currency,
        description: description.trim(),
        reference: reference.trim() || null,
        occurredAt: new Date(`${occurredAt}T12:00:00`).toISOString(),
        accountId: accountId || null,
        categoryId: categoryId || null,
        ...(editing ? {} : { workspaceId: workspaceId || null }),
        noteId: workspaceId ? null : noteId || null,
        attachmentUrl: normalizedAttachment,
      };

      const response = await fetch(
        editing
          ? `/api/finance/transactions/${transactionId}`
          : "/api/finance/transactions",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to save transaction.");
      }

      window.location.assign(financeHref("/workspace/finance/transactions"));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save transaction."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="finance-page">
      <div className="finance-header">
        <div>
          <div className="finance-eyebrow">MONEY MANAGEMENT</div>
          <h1>{editing ? "Edit transaction" : "Record transaction"}</h1>
          <p>Keep your financial records accurate and up to date.</p>
        </div>

        <Link
          className="finance-secondary-button"
          href={financeHref("/workspace/finance/transactions")}
        >
          <ArrowLeft size={16} /> Back to transactions
        </Link>
      </div>

      {error && (
        <div className="finance-error" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="finance-loading">
          <RefreshCw size={22} className="finance-spin" />
          Loading transaction form...
        </div>
      ) : (
        <form className="finance-form-card" onSubmit={submit}>
          {!canManage && (
            <div className="finance-error" role="status">
              This workspace is read-only for your role. Only workspace owners and admins can create or edit financial transactions.
            </div>
          )}

          <div className="finance-form-section">
            <h2>Transaction details</h2>
            <p>Enter the basic information for this financial record.</p>
          </div>

          <div className="finance-form-field">
            <span>Transaction type</span>
            <div className="finance-type-switch">
              <button
                type="button"
                className={type === "INCOME" ? "selected income" : ""}
                onClick={() => changeType("INCOME")}
              >
                Income
              </button>
              <button
                type="button"
                className={type === "EXPENSE" ? "selected expense" : ""}
                onClick={() => changeType("EXPENSE")}
              >
                Expense
              </button>
            </div>
          </div>

          <div className="finance-form-grid">
            <label className="finance-form-field">
              <span>Amount *</span>
              <input
                required
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
              />
            </label>

            <label className="finance-form-field">
              <span>Currency *</span>
              <select
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value);
                  setAccountId("");
                }}
              >
                <option value="NGN">NGN — Nigerian Naira</option>
                <option value="USD">USD — US Dollar</option>
                <option value="GBP">GBP — British Pound</option>
                <option value="EUR">EUR — Euro</option>
                <option value="GHS">GHS — Ghanaian Cedi</option>
                <option value="KES">KES — Kenyan Shilling</option>
                <option value="ZAR">ZAR — South African Rand</option>
              </select>
            </label>

            <label className="finance-form-field finance-form-wide">
              <span>Description *</span>
              <input
                required
                maxLength={300}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="e.g. Client payment, office supplies..."
              />
            </label>

            <label className="finance-form-field">
              <span>Date *</span>
              <input
                required
                type="date"
                value={occurredAt}
                onChange={(event) => setOccurredAt(event.target.value)}
              />
            </label>

            <label className="finance-form-field">
              <span>Reference (optional)</span>
              <input
                maxLength={120}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Receipt or payment reference"
              />
            </label>

            <label className="finance-form-field">
              <span>Account</span>
              <select
                value={accountId}
                onChange={(event) => setAccountId(event.target.value)}
              >
                <option value="">No account selected</option>
                {matchingAccounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name} · {account.currency}
                  </option>
                ))}
              </select>
              <small>Only accounts using {currency} are shown.</small>
            </label>

            <label className="finance-form-field">
              <span>Category</span>
              <select
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">Uncategorised</option>
                {matchingCategories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="finance-form-section">
            <h2>Business and document links</h2>
            <p>
              Optionally connect this transaction to a business workspace or an online receipt. Personal transactions may also link to an existing note.
            </p>
          </div>

          <div className="finance-form-grid">
            <label className="finance-form-field">
              <span>Business workspace</span>
              <select
                value={workspaceId}
                disabled={editing}
                onChange={(event) => {
                  const nextWorkspaceId = event.target.value;
                  const selected = workspaces.find(
                    (workspace) => workspace.id === nextWorkspaceId
                  );

                  setWorkspaceId(nextWorkspaceId);
                  setWorkspaceRole(selected?.role ?? null);
                  setAccounts([]);
                  setCategories([]);
                  setResourceLoading(true);
                  setAccountId("");
                  setCategoryId("");
                  setNoteId("");
                }}
              >
                <option value="">Personal / no workspace</option>
                {workspaces.map((workspace) => (
                  <option key={workspace.id} value={workspace.id}>
                    {workspace.name}
                  </option>
                ))}
              </select>
              {workspaces.length === 0 && (
                <small>
                  Create a workspace in the Business hub to link business
                  transactions.
                </small>
              )}
            </label>

            {!workspaceId && <label className="finance-form-field">
              <span>Related note</span>
              <select
                value={noteId}
                onChange={(event) => setNoteId(event.target.value)}
              >
                <option value="">No related note</option>
                {notes.map((note) => (
                  <option key={note.id} value={note.id}>
                    {note.title || "Untitled note"}
                  </option>
                ))}
              </select>
            </label>}

            <label className="finance-form-field finance-form-wide">
              <span>Receipt or invoice URL (optional)</span>
              <input
                type="url"
                inputMode="url"
                maxLength={2000}
                value={attachmentUrl}
                onChange={(event) => setAttachmentUrl(event.target.value)}
                placeholder="https://example.com/receipt"
              />
              <small>
                Enter a secure HTTPS link to an online receipt or invoice.
              </small>
            </label>
          </div>

          <div className="finance-form-footer">
            <Link
              className="finance-secondary-button"
              href={financeHref("/workspace/finance/transactions")}
            >
              Cancel
            </Link>

            <button
              className="finance-primary-button"
              type="submit"
              disabled={saving || resourceLoading || !canManage}
            >
              <Save size={16} />
              {saving
                ? "Saving..."
                : editing
                  ? "Save changes"
                  : "Record transaction"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}