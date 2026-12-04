"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FinanceWorkspaceSelector from "@/components/finance/FinanceWorkspaceSelector";
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  RefreshCw,
  Wallet,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  ArrowRight,
  CalendarDays,
} from "lucide-react";

type CurrencyTotal = {
  currency: string;
  income: string;
  expenses: string;
  netCashMovement: string;
  incomeCount: number;
  expenseCount: number;
};

type AccountBalance = {
  id: string;
  name: string;
  type: string;
  currency: string;
  openingBalance: string;
  balance: string;
};

type CashFlowMonth = {
  month: string;
  currencies: {
    currency: string;
    income: string;
    expenses: string;
    netCashMovement: string;
  }[];
};

type Budget = {
  id: string;
  name: string;
  amount: string;
  currency: string;
  spent: string;
  remaining: string;
  utilizationPercentage: string;
  isOverBudget: boolean;
  category?: { name: string; color: string } | null;
  workspace?: { name: string } | null;
};

type Transaction = {
  id: string;
  type: "INCOME" | "EXPENSE";
  amount: string;
  currency: string;
  description: string;
  occurredAt: string;
  account?: { name: string } | null;
  category?: { name: string; color: string } | null;
  workspace?: { name: string } | null;
};

type DashboardData = {
  period: { from: string; to: string };
  currencyTotals: CurrencyTotal[];
  accountBalances: AccountBalance[];
  cashFlow: CashFlowMonth[];
  budgets: Budget[];
  recentTransactions: Transaction[];
};

function money(amount: string | number, currency: string) {
  const value =
    typeof amount === "number"
      ? Number.isFinite(amount) ? String(amount) : "0"
      : amount;
  const safeValue = /^-?\d+(?:\.\d+)?$/.test(value) ? value : "0";

  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(safeValue as unknown as number);
  } catch {
    return `${currency} ${safeValue}`;
  }
}

function monthLabel(value: string) {
  const [year, month] = value.split("-");
  return new Date(Number(year), Number(month) - 1, 1).toLocaleDateString(
    "en",
    { month: "short", year: "2-digit" }
  );
}

function dateLabel(value: string) {
  return new Date(value).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function FinanceDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceInitialized, setWorkspaceInitialized] = useState(false);

  const loadDashboard = useCallback(async (
    start?: string,
    end?: string,
    selectedWorkspaceId = workspaceId
  ) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams();
      if (start) params.set("from", start);
      if (end) params.set("to", end);
      if (selectedWorkspaceId) params.set("workspaceId", selectedWorkspaceId);

      const query = params.toString();
      const response = await fetch(
        `/api/finance/dashboard${query ? `?${query}` : ""}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load Finance dashboard.");
      }

      setData(result);
      setFrom(result.period.from);
      setTo(result.period.to);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    const initialWorkspaceId = new URLSearchParams(
      window.location.search
    ).get("workspaceId");

    if (initialWorkspaceId) {
      setWorkspaceId(initialWorkspaceId);
    }

    setWorkspaceInitialized(true);
  }, []);

  useEffect(() => {
    if (!workspaceInitialized) return;
    void loadDashboard();
  }, [loadDashboard, workspaceInitialized]);

  const currencies = data?.currencyTotals ?? [];

  const financeHref = (path: string) =>
    workspaceId
      ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}`
      : path;

  return (
    <div className="finance-page">
      <div className="finance-header">
        <div>
          <div className="finance-eyebrow">MONEY MANAGEMENT</div>
          <h1>Finance</h1>
          <p>Understand your money. Track every transaction. Make better decisions.</p>
        </div>

        <div className="finance-header-actions">
          <button
            className="finance-secondary-button"
            onClick={() => void loadDashboard(from, to)}
            disabled={loading}
            type="button"
          >
            <RefreshCw size={16} />
            Refresh
          </button>
          <Link
            className="finance-secondary-button"
            href={financeHref("/workspace/finance/reports")}
          >
            Reports
          </Link>
          <a className="finance-primary-button" href={financeHref("/api/finance/export")}>
            <Download size={16} />
            Export CSV
          </a>
        </div>
      </div>

      <div className="finance-toolbar">
        <FinanceWorkspaceSelector
          value={workspaceId}
          onChange={setWorkspaceId}
        />
        <div className="finance-period-label">
          <CalendarDays size={17} />
          Reporting period
        </div>

        <div className="finance-date-controls">
          <label>
            <span>From</span>
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="finance-apply-button"
            onClick={() => void loadDashboard(from, to)}
            disabled={loading || !from || !to}
          >
            Apply
          </button>
        </div>
      </div>

      {error && (
        <div className="finance-error" role="alert">
          {error}
          <button onClick={() => void loadDashboard(from, to)} type="button">
            Try again
          </button>
        </div>
      )}

      {loading && !data ? (
        <div className="finance-loading">
          <RefreshCw size={22} className="finance-spin" />
          <span>Loading your financial information...</span>
        </div>
      ) : data ? (
        <>
          {currencies.length === 0 && (
            <div className="finance-empty">
              <div className="finance-empty-icon"><Wallet size={25} /></div>
              <h2>Your financial overview starts here</h2>
              <p>
                No transactions were recorded during this reporting period.
                Add an account and record your first income or expense to begin.
              </p>
              <Link href={financeHref("/workspace/finance/transactions/new")}>
                Record a transaction <ArrowRight size={16} />
              </Link>
            </div>
          )}

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Financial overview</h2>
                <p>
                  {dateLabel(data.period.from)} – {dateLabel(data.period.to)}
                </p>
              </div>
              <span className="finance-live-label">Your recorded data</span>
            </div>

            <div className="finance-summary-grid">
              {currencies.map((item) => (
                <div className="finance-currency-group" key={item.currency}>
                  <div className="finance-currency-heading">
                    <span>{item.currency}</span>
                    <span>
                      {item.incomeCount + item.expenseCount} transactions
                    </span>
                  </div>

                  <div className="finance-metric-grid">
                    <div className="finance-metric-card income">
                      <div className="finance-metric-top">
                        <span>Income</span>
                        <span className="finance-metric-icon"><ArrowDownRight size={18} /></span>
                      </div>
                      <strong>{money(item.income, item.currency)}</strong>
                      <small>{item.incomeCount} income records</small>
                    </div>

                    <div className="finance-metric-card expense">
                      <div className="finance-metric-top">
                        <span>Expenses</span>
                        <span className="finance-metric-icon"><ArrowUpRight size={18} /></span>
                      </div>
                      <strong>{money(item.expenses, item.currency)}</strong>
                      <small>{item.expenseCount} expense records</small>
                    </div>

                    <div className="finance-metric-card movement">
                      <div className="finance-metric-top">
                        <span>Net cash movement</span>
                        <span className="finance-metric-icon"><TrendingUp size={18} /></span>
                      </div>
                      <strong className={item.netCashMovement.startsWith("-") ? "negative" : ""}>
                        {money(item.netCashMovement, item.currency)}
                      </strong>
                      <small>Income minus expenses</small>
                    </div>
                  </div>
                </div>
              ))}

              {currencies.length === 0 && (
                <div className="finance-no-data">
                  No income or expense totals are available for this period.
                </div>
              )}
            </div>
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Account balances</h2>
                <p>Opening balances adjusted by all recorded transactions</p>
              </div>
              <Link href={financeHref("/workspace/finance/accounts")} className="finance-text-link">
                Manage accounts <ArrowRight size={15} />
              </Link>
            </div>

            {data.accountBalances.length > 0 ? (
              <div className="finance-account-grid">
                {data.accountBalances.map((account) => (
                  <div className="finance-account-card" key={account.id}>
                    <div className="finance-account-icon"><Wallet size={19} /></div>
                    <div className="finance-account-details">
                      <strong>{account.name}</strong>
                      <span>{account.type.replace("_", " ")}</span>
                    </div>
                    <div className="finance-account-balance">
                      <strong>{money(account.balance, account.currency)}</strong>
                      <span>{account.currency}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="finance-inline-empty">
                <Wallet size={20} />
                <span>No accounts created yet.</span>
                <Link href={financeHref("/workspace/finance/accounts")}>Create an account</Link>
              </div>
            )}
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Cash flow history</h2>
                <p>Income and expenses over the last six calendar months</p>
              </div>
            </div>

            <div className="finance-cashflow-card">
              {data.cashFlow.map((month) => (
                <div className="finance-month-row" key={month.month}>
                  <div className="finance-month-label">{monthLabel(month.month)}</div>
                  <div className="finance-month-values">
                    {month.currencies.length > 0 ? (
                      month.currencies.map((entry) => (
                        <div className="finance-month-currency" key={entry.currency}>
                          <strong>{entry.currency}</strong>
                          <span className="finance-income-value">
                            <TrendingUp size={13} />
                            {money(entry.income, entry.currency)}
                          </span>
                          <span className="finance-expense-value">
                            <TrendingDown size={13} />
                            {money(entry.expenses, entry.currency)}
                          </span>
                          <span className="finance-net-value">
                            Net: {money(entry.netCashMovement, entry.currency)}
                          </span>
                        </div>
                      ))
                    ) : (
                      <span className="finance-no-month-data">No recorded transactions</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Budget tracking</h2>
                <p>Spending against budgets overlapping this reporting period</p>
              </div>
              <Link href={financeHref("/workspace/finance/budgets")} className="finance-text-link">
                All budgets <ArrowRight size={15} />
              </Link>
            </div>

            {data.budgets.length > 0 ? (
              <div className="finance-budget-grid">
                {data.budgets.map((budget) => {
                  const percentage = Math.max(
                    0,
                    Math.min(100, Number(budget.utilizationPercentage) || 0)
                  );

                  return (
                    <div className="finance-budget-card" key={budget.id}>
                      <div className="finance-budget-top">
                        <div className="finance-budget-name">
                          <span
                            className="finance-budget-dot"
                            style={{ backgroundColor: budget.category?.color || "#3157D5" }}
                          />
                          <div>
                            <strong>{budget.name}</strong>
                            <small>
                              {budget.category?.name || budget.workspace?.name || "General budget"}
                            </small>
                          </div>
                        </div>
                        <span className={budget.isOverBudget ? "finance-over-budget" : "finance-budget-status"}>
                          {budget.isOverBudget ? "Over budget" : "On track"}
                        </span>
                      </div>

                      <div className="finance-budget-amounts">
                        <strong>{money(budget.spent, budget.currency)}</strong>
                        <span>of {money(budget.amount, budget.currency)}</span>
                      </div>

                      <div className="finance-progress-track">
                        <div
                          className={`finance-progress-fill ${budget.isOverBudget ? "over" : ""}`}
                          style={{ width: `${percentage}%` }}
                        />
                      </div>

                      <div className="finance-budget-footer">
                        <span>{budget.utilizationPercentage}% used</span>
                        <span>
                          {money(budget.remaining, budget.currency)} remaining
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="finance-inline-empty">
                <PiggyBank size={20} />
                <span>No budgets available for this period.</span>
                <Link href={financeHref("/workspace/finance/budgets")}>Create a budget</Link>
              </div>
            )}
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Recent transactions</h2>
                <p>Your latest recorded financial activity</p>
              </div>
              <Link href={financeHref("/workspace/finance/transactions")} className="finance-text-link">
                View transactions <ArrowRight size={15} />
              </Link>
            </div>

            {data.recentTransactions.length > 0 ? (
              <div className="finance-table-wrap">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th>Transaction</th>
                      <th>Category</th>
                      <th>Account</th>
                      <th>Date</th>
                      <th className="align-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentTransactions.map((transaction) => (
                      <tr key={transaction.id}>
                        <td>
                          <div className="finance-transaction-name">
                            <span className={`finance-transaction-icon ${transaction.type.toLowerCase()}`}>
                              {transaction.type === "INCOME" ? <ArrowDownRight size={17} /> : <ArrowUpRight size={17} />}
                            </span>
                            <div>
                              <strong>{transaction.description}</strong>
                              <small>{transaction.workspace?.name || "Personal finance"}</small>
                            </div>
                          </div>
                        </td>
                        <td>{transaction.category?.name || "Uncategorised"}</td>
                        <td>{transaction.account?.name || "—"}</td>
                        <td>{dateLabel(transaction.occurredAt)}</td>
                        <td className={`align-right finance-transaction-amount ${transaction.type.toLowerCase()}`}>
                          {transaction.type === "INCOME" ? "+" : "−"}
                          {money(transaction.amount, transaction.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="finance-inline-empty">
                <span>No transactions recorded yet.</span>
                <Link href={financeHref("/workspace/finance/transactions/new")}>Record your first transaction</Link>
              </div>
            )}
          </section>

          <div className="finance-bottom-actions">
            <Link href={financeHref("/workspace/finance/transactions/new")}>
              <ArrowRight size={16} /> Record transaction
            </Link>
            <Link href={financeHref("/workspace/finance/accounts")}>
              <Wallet size={16} /> Manage accounts
            </Link>
            <Link href={financeHref("/workspace/finance/budgets")}>
              <PiggyBank size={16} /> Manage budgets
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
