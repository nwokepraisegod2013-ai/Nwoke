"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import FinanceWorkspaceSelector from "@/components/finance/FinanceWorkspaceSelector";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Printer,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";

type ProfitAndLoss = {
  currency: string;
  income: string;
  expenses: string;
  netProfit: string;
  incomeCount: number;
  expenseCount: number;
  totalTransactions: number;
};

type CategoryBreakdown = {
  categoryId: string | null;
  categoryName: string;
  categoryColor: string | null;
  currency: string;
  type: "INCOME" | "EXPENSE";
  total: string;
  transactionCount: number;
};

type CashFlow = {
  month: string;
  currency: string;
  income: string;
  expenses: string;
  netCashMovement: string;
};

type ReportData = {
  period: { from: string; to: string };
  basis: "CASH";
  profitAndLoss: ProfitAndLoss[];
  currencySummaries: {
    currency: string;
    type: "INCOME" | "EXPENSE";
    total: string;
    transactionCount: number;
  }[];
  categoryBreakdown: CategoryBreakdown[];
  cashFlow: CashFlow[];
};

type PeriodPreset = "month" | "quarter" | "year" | "custom";

function localDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getPresetRange(preset: Exclude<PeriodPreset, "custom">, now = new Date()) {
  const year = now.getFullYear();
  const month = now.getMonth();

  if (preset === "year") {
    return {
      from: `${year}-01-01`,
      to: `${year}-12-31`,
    };
  }

  if (preset === "quarter") {
    const firstMonth = Math.floor(month / 3) * 3;

    return {
      from: localDateString(new Date(year, firstMonth, 1)),
      to: localDateString(new Date(year, firstMonth + 3, 0)),
    };
  }

  return {
    from: localDateString(new Date(year, month, 1)),
    to: localDateString(now),
  };
}

function money(value: string, currency: string) {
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
    "en-NG",
    { month: "short", year: "numeric" }
  );
}

function dateLabel(value: string) {
  return new Date(`${value}T12:00:00`).toLocaleDateString("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function FinanceReports() {
  const initialRange = getPresetRange("month");

  const [workspaceId, setWorkspaceId] = useState("");
  const [workspaceInitialized, setWorkspaceInitialized] = useState(false);
  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [from, setFrom] = useState(initialRange.from);
  const [to, setTo] = useState(initialRange.to);
  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadReports = useCallback(async (
    start: string,
    end: string,
    selectedWorkspaceId: string
  ) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        from: start,
        to: end,
      });

      if (selectedWorkspaceId) {
        params.set("workspaceId", selectedWorkspaceId);
      }

      const response = await fetch(
        `/api/finance/reports?${params.toString()}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to generate finance reports.");
      }

      setData(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to generate finance reports."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialWorkspaceId = params.get("workspaceId") || "";

    setWorkspaceId(initialWorkspaceId);
    setWorkspaceInitialized(true);
  }, []);

  useEffect(() => {
    if (!workspaceInitialized) return;
    void loadReports(from, to, workspaceId);
  }, [workspaceInitialized, loadReports, from, to, workspaceId]);

  function changePreset(nextPreset: PeriodPreset) {
    setPreset(nextPreset);

    if (nextPreset === "custom") return;

    const range = getPresetRange(nextPreset);
    setFrom(range.from);
    setTo(range.to);
    void loadReports(range.from, range.to, workspaceId);
  }

  function applyCustomRange() {
    if (!from || !to) {
      setError("Select both a start date and an end date.");
      return;
    }

    if (from > to) {
      setError("The start date must not be after the end date.");
      return;
    }

    setPreset("custom");
    void loadReports(from, to, workspaceId);
  }

  function changeWorkspace(nextWorkspaceId: string) {
    setWorkspaceId(nextWorkspaceId);
    void loadReports(from, to, nextWorkspaceId);

    const nextUrl = new URL(window.location.href);

    if (nextWorkspaceId) {
      nextUrl.searchParams.set("workspaceId", nextWorkspaceId);
    } else {
      nextUrl.searchParams.delete("workspaceId");
    }

    window.history.replaceState({}, "", `${nextUrl.pathname}${nextUrl.search}`);
  }

  const financeHref = (path: string) =>
    workspaceId
      ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}`
      : path;

  const expenseCategories = data?.categoryBreakdown.filter(
    (item) => item.type === "EXPENSE"
  ) ?? [];

  const incomeCategories = data?.categoryBreakdown.filter(
    (item) => item.type === "INCOME"
  ) ?? [];

  return (
    <div className="finance-page">
      <div className="finance-header">
        <div>
          <div className="finance-eyebrow">FINANCIAL INTELLIGENCE</div>
          <h1>Finance Reports</h1>
          <p>Review income, expenses, cash-basis profit and monthly cash movement.</p>
        </div>

        <div className="finance-header-actions">
          <button
            type="button"
            className="finance-secondary-button finance-report-print-button"
            onClick={() => window.print()}
            disabled={loading || !data}
          >
            <Printer size={16} />
            Print / Save PDF
          </button>
          <button
            type="button"
            className="finance-secondary-button"
            onClick={() => void loadReports(from, to, workspaceId)}
            disabled={loading}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
          <Link
            className="finance-secondary-button"
            href={financeHref("/workspace/finance")}
          >
            <ArrowLeft size={16} />
            Finance overview
          </Link>
        </div>
      </div>

      <div className="finance-toolbar finance-report-toolbar">
        <FinanceWorkspaceSelector
          value={workspaceId}
          onChange={changeWorkspace}
        />

        <div className="finance-report-period">
          <div className="finance-period-label">
            <CalendarDays size={17} />
            Reporting period
          </div>

          <div className="finance-report-presets">
            <button
              type="button"
              className={preset === "month" ? "selected" : ""}
              onClick={() => changePreset("month")}
            >
              Monthly
            </button>
            <button
              type="button"
              className={preset === "quarter" ? "selected" : ""}
              onClick={() => changePreset("quarter")}
            >
              Quarterly
            </button>
            <button
              type="button"
              className={preset === "year" ? "selected" : ""}
              onClick={() => changePreset("year")}
            >
              Annual
            </button>
            <button
              type="button"
              className={preset === "custom" ? "selected" : ""}
              onClick={() => setPreset("custom")}
            >
              Custom
            </button>
          </div>
        </div>

        <div className="finance-date-controls">
          <label>
            <span>From</span>
            <input
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPreset("custom");
              }}
            />
          </label>
          <label>
            <span>To</span>
            <input
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPreset("custom");
              }}
            />
          </label>
          <button
            type="button"
            className="finance-apply-button"
            onClick={applyCustomRange}
            disabled={loading || !from || !to}
          >
            Apply
          </button>
        </div>
      </div>

      {error && (
        <div className="finance-error" role="alert">
          {error}
          <button
            type="button"
            onClick={() => void loadReports(from, to, workspaceId)}
          >
            Try again
          </button>
        </div>
      )}

      <div className="finance-report-period-note">
        <span>
          <CalendarDays size={15} />
          {dateLabel(from)} – {dateLabel(to)}
        </span>
        <span className="finance-live-label">Based on recorded transactions</span>
      </div>

      {loading && !data ? (
        <div className="finance-loading">
          <RefreshCw size={22} className="finance-spin" />
          <span>Generating your financial reports...</span>
        </div>
      ) : data ? (
        <>
          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Profit and loss</h2>
                <p>Cash-basis summary, calculated separately for each currency.</p>
              </div>
              <span className="finance-live-label">Cash basis</span>
            </div>

            {data.profitAndLoss.length > 0 ? (
              <div className="finance-report-currency-grid">
                {data.profitAndLoss.map((item) => (
                  <article className="finance-report-currency-card" key={item.currency}>
                    <div className="finance-currency-heading">
                      <span>{item.currency}</span>
                      <span>{item.totalTransactions} transactions</span>
                    </div>

                    <div className="finance-report-metrics">
                      <div>
                        <span><TrendingUp size={15} /> Income</span>
                        <strong className="finance-report-income">
                          {money(item.income, item.currency)}
                        </strong>
                        <small>{item.incomeCount} records</small>
                      </div>
                      <div>
                        <span><TrendingDown size={15} /> Expenses</span>
                        <strong className="finance-report-expense">
                          {money(item.expenses, item.currency)}
                        </strong>
                        <small>{item.expenseCount} records</small>
                      </div>
                    </div>

                    <div className="finance-report-net">
                      <span>Net profit / loss</span>
                      <strong className={item.netProfit.startsWith("-") ? "negative" : ""}>
                        {money(item.netProfit, item.currency)}
                      </strong>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="finance-empty">
                <div className="finance-empty-icon"><Wallet size={25} /></div>
                <h2>No financial activity in this period</h2>
                <p>
                  There are no recorded income or expense transactions for the
                  selected dates and finance scope.
                </p>
                <Link href={financeHref("/workspace/finance/transactions/new")}>
                  Record a transaction <ArrowRight size={16} />
                </Link>
              </div>
            )}
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Category breakdown</h2>
                <p>Recorded income and expenses grouped by category and currency.</p>
              </div>
            </div>

            <div className="finance-report-breakdown-grid">
              <div className="finance-report-panel">
                <h3>Expenses by category</h3>
                {expenseCategories.length > 0 ? (
                  <div className="finance-report-category-list">
                    {expenseCategories.map((item, index) => (
                      <div
                        className="finance-report-category-row"
                        key={`${item.currency}:${item.categoryId ?? "none"}:${index}`}
                      >
                        <div className="finance-report-category-name">
                          <span
                            className="finance-report-category-dot"
                            style={{ backgroundColor: item.categoryColor || "#94a3b8" }}
                          />
                          <div>
                            <strong>{item.categoryName}</strong>
                            <small>{item.currency} · {item.transactionCount} records</small>
                          </div>
                        </div>
                        <strong>{money(item.total, item.currency)}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="finance-report-empty">No expense records in this period.</p>
                )}
              </div>

              <div className="finance-report-panel">
                <h3>Income by category</h3>
                {incomeCategories.length > 0 ? (
                  <div className="finance-report-category-list">
                    {incomeCategories.map((item, index) => (
                      <div
                        className="finance-report-category-row"
                        key={`${item.currency}:${item.categoryId ?? "none"}:${index}`}
                      >
                        <div className="finance-report-category-name">
                          <span
                            className="finance-report-category-dot"
                            style={{ backgroundColor: item.categoryColor || "#94a3b8" }}
                          />
                          <div>
                            <strong>{item.categoryName}</strong>
                            <small>{item.currency} · {item.transactionCount} records</small>
                          </div>
                        </div>
                        <strong>{money(item.total, item.currency)}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="finance-report-empty">No income records in this period.</p>
                )}
              </div>
            </div>
          </section>

          <section className="finance-section">
            <div className="finance-section-heading">
              <div>
                <h2>Monthly cash flow</h2>
                <p>Income minus expenses for each month, without mixing currencies.</p>
              </div>
            </div>

            {data.cashFlow.length > 0 ? (
              <div className="finance-report-table-wrap">
                <table className="finance-report-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Currency</th>
                      <th>Income</th>
                      <th>Expenses</th>
                      <th>Net cash movement</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.cashFlow.map((item) => (
                      <tr key={`${item.month}:${item.currency}`}>
                        <td>{monthLabel(item.month)}</td>
                        <td>{item.currency}</td>
                        <td className="finance-report-income">
                          {money(item.income, item.currency)}
                        </td>
                        <td className="finance-report-expense">
                          {money(item.expenses, item.currency)}
                        </td>
                        <td className={item.netCashMovement.startsWith("-") ? "negative" : ""}>
                          {money(item.netCashMovement, item.currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="finance-report-empty">
                No monthly cash-flow data is available for this period.
              </div>
            )}
          </section>

          <p className="finance-report-disclaimer">
            These reports use recorded transactions on a cash basis. Net profit
            is calculated as recorded income minus recorded expenses; it is not
            an accrual-accounting or tax statement.
          </p>
        </>
      ) : null}
    </div>
  );
}