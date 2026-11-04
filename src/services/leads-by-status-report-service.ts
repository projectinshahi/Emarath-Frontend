import { apiGet } from "@/lib/api-client";
import { downloadCsv } from "@/lib/download";
import { keyRange } from "@/lib/date-time-range";
import type { LeadListItem } from "@/services/leads-service";
import type { ListResult } from "@/types";

/**
 * One lead in the detailed view (RPT-02.3), mirroring the backend `LeadsByStatusLeadRow`:
 * the Leads list's own row — so the report's columns are the list's, fed by the same
 * mapping — plus the status's stage colour KEY (`violet`, `amber`, …) or null, mapped to
 * tokens via stage-palette.
 */
export type LeadsByStatusLeadRow = LeadListItem & {
  statusColor: string | null;
};

/** One breakdown row: lead count at a status + its stage colour key, mirroring `StatusCountRow`. */
export interface StatusCountRow {
  status: string;
  count: number;
  color: string | null;
}

/** The report's filters (RPT-02.3 AC3). */
export interface LeadsByStatusFilters {
  /** The date window's bounds — ISO instants from `periodRange`, half-open [from, to). */
  from?: string;
  to?: string;
  /** Which lead date the window applies to; the server defaults to creation. */
  dateField?: LeadsByStatusDateField;
  team?: string[];
  /** Assigned-agent user ids (toolbar "Sales Agent"). */
  agent?: string[];
  /** Lead status names (toolbar "Lead Status"). */
  status?: string[];
  /** One exact board name (toolbar "Pipeline"). */
  pipeline?: string;
  /** The Filter builder's applied conditions (ADR-0039) — the same JSON param the Leads list sends. */
  conditions?: string;
}

/** Which lead date the "By Date" window applies to (RPT-02.3). */
export type LeadsByStatusDateField = "created" | "statusChanged";

export const DATE_FIELD_OPTIONS: readonly {
  value: LeadsByStatusDateField;
  label: string;
}[] = [
  { value: "created", label: "Created Date" },
  { value: "statusChanged", label: "Status Changed Date" },
];

export type DatePeriodKey =
  | "today"
  | "yesterday"
  | "thisWeek"
  | "lastWeek"
  | "thisMonth"
  | "lastMonth"
  | "thisYear"
  | "lastYear"
  /** The Analytics Sales reports' presets (Workpex's Oct 2026 date menu), offered there only. */
  | "last7Days"
  | "last30Days"
  | "thisQuarter"
  | "lastQuarter"
  | "thisFinancialYear"
  | "lastFinancialYear"
  | "custom";

/** The "By Date" presets in the reference's order; "custom" opens the From/To pickers. */
export const DATE_PERIODS: readonly { key: DatePeriodKey; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "thisWeek", label: "This Week" },
  { key: "lastWeek", label: "Last Week" },
  { key: "thisMonth", label: "This Month" },
  { key: "lastMonth", label: "Last Month" },
  { key: "thisYear", label: "This Year" },
  { key: "lastYear", label: "Last Year" },
  { key: "custom", label: "Custom" },
];

export function isDatePeriodKey(value: string | null): value is DatePeriodKey {
  return DATE_PERIODS.some((preset) => preset.key === value);
}

/** Monday — the UAE working week. */
const WEEK_STARTS_ON = 1;

/**
 * January: the calendar year, the usual UAE financial year. Workpex never shows the range its
 * "This Financial Year" means, so this is an assumption awaiting the client (ADR-0099).
 */
const FINANCIAL_YEAR_STARTS_IN = 0;

/**
 * The half-open [from, to) window of instants a preset means, computed in the client's
 * timezone (matching day-boundaries.ts) so "today" is the user's today. Custom takes the
 * picker's date keys — a day, or a day with a time (`YYYY-MM-DD[THH:mm]`, see
 * lib/date-time-range) — end inclusive.
 */
export function periodRange(
  key: DatePeriodKey,
  custom: { from?: string; to?: string } = {},
  now = new Date(),
): { from?: string; to?: string } {
  const day = (d: Date, offset = 0) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate() + offset);
  const month = (offset = 0) =>
    new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const year = (offset = 0) => new Date(now.getFullYear() + offset, 0, 1);
  const quarter = (offset = 0) =>
    new Date(
      now.getFullYear(),
      Math.floor(now.getMonth() / 3) * 3 + offset * 3,
      1,
    );
  const financialYear = (offset = 0) =>
    new Date(
      now.getFullYear() -
        (now.getMonth() < FINANCIAL_YEAR_STARTS_IN ? 1 : 0) +
        offset,
      FINANCIAL_YEAR_STARTS_IN,
      1,
    );
  const today = day(now);
  const week = day(today, -((today.getDay() - WEEK_STARTS_ON + 7) % 7));
  const window = (from: Date, to: Date) => ({
    from: from.toISOString(),
    to: to.toISOString(),
  });
  switch (key) {
    case "today":
      return window(today, day(today, 1));
    case "yesterday":
      return window(day(today, -1), today);
    case "thisWeek":
      return window(week, day(week, 7));
    case "lastWeek":
      return window(day(week, -7), week);
    case "thisMonth":
      return window(month(), month(1));
    case "lastMonth":
      return window(month(-1), month());
    case "thisYear":
      return window(year(), year(1));
    case "lastYear":
      return window(year(-1), year());
    case "last7Days":
      return window(day(today, -6), day(today, 1));
    case "last30Days":
      return window(day(today, -29), day(today, 1));
    case "thisQuarter":
      return window(quarter(), quarter(1));
    case "lastQuarter":
      return window(quarter(-1), quarter());
    case "thisFinancialYear":
      return window(financialYear(), financialYear(1));
    case "lastFinancialYear":
      return window(financialYear(-1), financialYear());
    case "custom":
      return keyRange(custom.from, custom.to);
  }
}

function appendFilters(
  params: URLSearchParams,
  filters: LeadsByStatusFilters,
): void {
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.dateField) params.set("dateField", filters.dateField);
  if (filters.pipeline) params.set("pipeline", filters.pipeline);
  if (filters.conditions) params.set("conditions", filters.conditions);
  for (const team of filters.team ?? []) params.append("team", team);
  for (const agent of filters.agent ?? []) params.append("agent", agent);
  for (const status of filters.status ?? []) params.append("status", status);
}

/** One scoped page of leads with their status (detailed view). */
export function fetchLeadsByStatusDetailed(
  page: number,
  size: number,
  filters: LeadsByStatusFilters,
  signal?: AbortSignal,
): Promise<ListResult<LeadsByStatusLeadRow>> {
  const params = new URLSearchParams({
    page: String(page),
    size: String(size),
  });
  appendFilters(params, filters);
  return apiGet<ListResult<LeadsByStatusLeadRow>>(
    "/reports/leads/by-status",
    params,
    signal,
  );
}

/** Lead counts per status + colour (summary view — drives the table and the chart). */
export function fetchLeadsByStatusSummary(
  filters: LeadsByStatusFilters,
  signal?: AbortSignal,
): Promise<ListResult<StatusCountRow>> {
  const params = new URLSearchParams();
  appendFilters(params, filters);
  return apiGet<ListResult<StatusCountRow>>(
    "/reports/leads/by-status/summary",
    params,
    signal,
  );
}

/** The team values the filter offers (AC3). */
export function fetchLeadsByStatusFilterOptions(
  signal?: AbortSignal,
): Promise<{ teams: string[] }> {
  return apiGet<{ teams: string[] }>(
    "/reports/leads/by-status/filter-options",
    undefined,
    signal,
  );
}

/**
 * Downloads the CSV for the current filters (AC5). Fetched through the API client, so an
 * expired session is refreshed and a refused export throws an `ApiError` the report shows;
 * the server applies the caller's role scope. Never a client-side dump.
 */
export function downloadLeadsByStatusExport(
  filters: LeadsByStatusFilters,
): Promise<void> {
  const params = new URLSearchParams();
  appendFilters(params, filters);
  return downloadCsv(
    "/reports/leads/by-status/export",
    params,
    "leads-by-status",
  );
}
