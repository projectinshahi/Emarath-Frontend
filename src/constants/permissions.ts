import { USER_ROLES, type UserRole } from "./roles";

/**
 * Role-based capabilities (AUTH-02.2). One central map from a capability to the roles that
 * hold it — screens ask `can(role, capability)` and never test a role inline (AC5), so
 * changing who may do something is a one-line edit here, not a hunt across screens.
 *
 * Only capabilities the backlog or the client CRM specification (CLAUDE.md §1A) explicitly
 * confirms are defined:
 *   • reassignLeads / viewTeamMetrics — "only managers and admins see team-wide dashboard
 *     metrics and reassignment tools" (AUTH-02.2 description).
 *   • useSalesModules — the sales modules belong to the five sales roles; the post-sale
 *     roles (Logistics, QC, Accounts) hold no sales access, and the backend refuses them
 *     (ADR-0084). Hiding here only spares them screens that would answer 403.
 *   • useLogistics — the order queue: the Logistics roles and QC work every order, the
 *     sales roles read their own converted leads' (client clarifications 2026-09-23 CD-8/CD-10
 *     and 2026-10-01 Q1), and Accounts reads the Delivered orders only, with no action.
 *     It mirrors the backend's LOGISTICS_READ_ROLES, which is what actually enforces it — the
 *     Delivered-only scope and the empty actions included.
 *   • useAccounts — the Accounts records (ADR-0096): the Accounts Executive and the admin. It
 *     mirrors the backend's ACCOUNTS_READ_ROLES, which is what actually enforces it; what each
 *     may do to a record is the record's own `allowedMoves` / `canCorrect`.
 *   • manageStages — add, rename, recolour, reorder and delete pipeline stages: admins and
 *     sales managers only (owner decision 2026-10-07, KAN-05.2 AC5). Mirrors the
 *     backend's @Roles on the stage writes, which is what actually enforces it.
 *   • beAssignedLeads — who a lead may be assigned to: the lead-handling roles (LEAD-06.2).
 *     Mirrors the backend's ASSIGNABLE_ROLES, which refuses anyone else on create, edit and
 *     reassign; the New Lead form only pre-fills its own user when they hold it.
 *   • moveLeadPipelines — move a lead from one pipeline to another (Change Pipeline, the
 *     detail page's pipeline switcher, the edit form's Pipeline field): admins and sales
 *     managers only (ADR-0093 B5). Mirrors the backend's PIPELINE_MOVE_ROLES, which is what
 *     actually enforces it.
 *   • exportLogistics — download the QC-verified orders for the delivery partner (3PL-01): the
 *     roles that dispatch. Mirrors the backend's EXPORT_ROLES, which is what actually enforces it.
 *   • exportAuditLog — download the Audit Log under its filters as a CSV (functional spec 8.4):
 *     the Super Admin only. MIS stays without it in every mode while AUD-M is open, as the
 *     backend's own `@Roles` on the export does.
 *   • deleteRecords — permanently delete a lead (single or bulk) or delete a follow-up: the admin
 *     only (client "CRM Users and Permissions" §4, ADR-0100). Mirrors the backend's
 *     RECORD_DELETE_ROLES, which is what actually enforces it; everyone else archives.
 *   • viewSalesData — read the sales screens (Dashboard, Leads, Activities, Call Dashboard,
 *     Reports, Analytics): the sales roles, and MIS read-only (R1).
 *   • writeRecords — any control that creates, changes or removes a business record: every role
 *     except MIS, which is read-only (client PDF §3.8, R1). Each such call is still refused by the
 *     server on its own.
 *   • useDocuments — the Documents area: every role except MIS (not in the client's matrix, Q-DOC).
 *   • listenCallRecordings — call recordings: Admin and Sales Managers only (client 3CX answer
 *     Q11, 2026-11-26). The backend sends the recording link to no one else, which is what
 *     actually enforces it; this only words the control for everyone else.
 *
 * MIS (R1) is the one role whose screens follow the coordinated permission mode (P1, A1): while
 * the session reports `shadow` (as shipped) MIS sees exactly what it saw before R1; only when it
 * reports `enforce` does MIS get its read-only screens. This mirrors the backend, where MIS passes
 * no route until the mode enforces.
 * Every other role/menu mapping is unresolved (awaiting Product Owner) and deliberately
 * absent, so nothing here restricts a surface the business has not signed off.
 */
export type Capability =
  | "reassignLeads"
  | "viewTeamMetrics"
  | "useSalesModules"
  | "useLogistics"
  | "useAccounts"
  | "manageStages"
  | "beAssignedLeads"
  | "moveLeadPipelines"
  | "exportLogistics"
  | "exportAuditLog"
  | "deleteRecords"
  | "viewSalesData"
  | "writeRecords"
  | "useDocuments"
  | "listenCallRecordings";

/** The coordinated permission mode the session reports (P1): `shadow` until activation. */
export type PermissionMode = "shadow" | "enforce";

const MANAGERS_AND_ADMINS: readonly UserRole[] = [
  "SUPERADMIN",
  "SALES_MANAGER",
];

const SALES_ROLES: readonly UserRole[] = [
  "SUPERADMIN",
  "SALES_MANAGER",
  "SALES_AGENT",
  "CUSTOMER_SERVICE_AGENT",
  "MARKETING_ANALYST",
];

const CAPABILITY_ROLES: Record<Capability, readonly UserRole[]> = {
  reassignLeads: MANAGERS_AND_ADMINS,
  viewTeamMetrics: MANAGERS_AND_ADMINS,
  manageStages: MANAGERS_AND_ADMINS,
  useSalesModules: SALES_ROLES,
  useLogistics: [
    ...SALES_ROLES,
    "LOGISTICS_MANAGER",
    "LOGISTICS_EXECUTIVE",
    "QC",
    "ACCOUNTS_EXECUTIVE",
  ],
  useAccounts: ["SUPERADMIN", "ACCOUNTS_EXECUTIVE"],
  beAssignedLeads: ["SALES_AGENT", "SALES_MANAGER", "CUSTOMER_SERVICE_AGENT"],
  moveLeadPipelines: MANAGERS_AND_ADMINS,
  exportLogistics: ["SUPERADMIN", "LOGISTICS_MANAGER", "LOGISTICS_EXECUTIVE"],
  exportAuditLog: ["SUPERADMIN"],
  deleteRecords: ["SUPERADMIN"],
  viewSalesData: SALES_ROLES,
  writeRecords: USER_ROLES,
  useDocuments: USER_ROLES,
  listenCallRecordings: MANAGERS_AND_ADMINS,
};

/** What MIS holds once the coordinated mode enforces (R1); in shadow it holds the map above. */
const MIS_WHEN_ENFORCED: Partial<Record<Capability, boolean>> = {
  viewSalesData: true,
  viewTeamMetrics: true,
  useLogistics: true,
  useAccounts: true,
  exportLogistics: true,
  writeRecords: false,
  useDocuments: false,
};

/** The one settings page in MIS's read-only access (client PDF: MIS Audit Logs "V X"). */
const MIS_SETTINGS_PAGE = "/settings/users-access/audit-log";

/**
 * Whether a page lies outside MIS's read-only access once the coordinated mode enforces (R1):
 * Kanban and the import pages (sales-only), Documents (Q-DOC), Integrations, and every settings
 * page but the Audit Log; the Settings hub itself stays, showing only that page. False for every
 * other role and in shadow, so no other role's pages change. The server refuses those pages' data
 * to MIS on its own; this only keeps MIS from landing on a screen that cannot load.
 */
export function misPageClosed(
  role: UserRole | null | undefined,
  mode: PermissionMode | undefined,
  pathname: string,
): boolean {
  if (role !== "MIS" || mode !== "enforce") return false;
  const under = (prefix: string) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`);
  if (under("/settings")) {
    return pathname !== "/settings" && !under(MIS_SETTINGS_PAGE);
  }
  return ["/leads/kanban", "/leads/import", "/documents", "/integrations"].some(
    under,
  );
}

/**
 * True when the role holds the capability. Unknown/absent role holds nothing (fail-closed).
 * `mode` is the session's `permissionMode`; it changes MIS's answers only (see above).
 */
export function can(
  role: UserRole | null | undefined,
  capability: Capability,
  mode?: PermissionMode,
): boolean {
  if (role === "MIS" && mode === "enforce") {
    const enforced = MIS_WHEN_ENFORCED[capability];
    if (enforced !== undefined) return enforced;
  }
  return role != null && CAPABILITY_ROLES[capability].includes(role);
}
