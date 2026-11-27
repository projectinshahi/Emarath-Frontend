/**
 * Self-check for MIS's read-only screens (R1): what each role holds in each coordinated mode, and
 * which pages close to MIS. No test runner is configured, so this is a plain assert script
 * compiled with the repo's own TypeScript (the `format.check.ts` rule), run from the repository
 * root:
 *
 *     npx tsc src/lib/mis-read-only.check.ts --outDir .check --module commonjs \
 *       --target es2022 --moduleResolution node --esModuleInterop --strict \
 *       && node .check/lib/mis-read-only.check.js
 *
 * The sidebar and the home page are checked in a browser (`scripts/verify/nav-matrix.mjs`): the
 * navigation module imports through the `@/` alias, which this compile does not resolve.
 */
import assert from "node:assert/strict";
import {
  can,
  misPageClosed,
  type Capability,
  type PermissionMode,
} from "../constants/permissions";
import { USER_ROLES } from "../constants/roles";

const CAPABILITIES: readonly Capability[] = [
  "reassignLeads",
  "viewTeamMetrics",
  "useSalesModules",
  "useLogistics",
  "useAccounts",
  "manageStages",
  "beAssignedLeads",
  "moveLeadPipelines",
  "exportLogistics",
  "exportAuditLog",
  "deleteRecords",
  "viewSalesData",
  "writeRecords",
  "useDocuments",
  "listenCallRecordings",
];
const MODES: readonly (PermissionMode | undefined)[] = [
  undefined,
  "shadow",
  "enforce",
];

// ---------------------------------------------------------------------------------------------
// The mode changes MIS's answers only: every other role holds the same in every mode.
for (const role of USER_ROLES.filter((r) => r !== "MIS")) {
  for (const capability of CAPABILITIES) {
    const before = can(role, capability);
    for (const mode of MODES) {
      assert.equal(
        can(role, capability, mode),
        before,
        `${role} ${capability} ${mode}`,
      );
    }
  }
  assert.equal(can(role, "writeRecords"), true, `${role} writes`);
  assert.equal(can(role, "useDocuments"), true, `${role} keeps Documents`);
}

// While the mode is not `enforce` (as shipped), MIS sees exactly what it saw before R1:
// Documents, no sales, Logistics or Accounts screen.
for (const mode of [undefined, "shadow"] as const) {
  for (const capability of [
    "viewSalesData",
    "useSalesModules",
    "viewTeamMetrics",
    "useLogistics",
    "useAccounts",
    "exportLogistics",
  ] as const) {
    assert.equal(can("MIS", capability, mode), false, `MIS ${capability}`);
  }
  assert.equal(can("MIS", "useDocuments", mode), true, "MIS keeps Documents");
  assert.equal(can("MIS", "writeRecords", mode), true, "MIS unchanged");
}

// Once it enforces: the client's read-only column (R1-D1..D7).
const MIS_ENFORCED: Record<Capability, boolean> = {
  viewSalesData: true,
  viewTeamMetrics: true,
  useLogistics: true,
  useAccounts: true,
  exportLogistics: true,
  // The Audit Log export stays the Admin's while AUD-M is open, whatever the mode.
  exportAuditLog: false,
  writeRecords: false,
  useDocuments: false,
  useSalesModules: false, // Kanban, Integrations
  reassignLeads: false,
  manageStages: false,
  beAssignedLeads: false,
  moveLeadPipelines: false,
  deleteRecords: false,
  // Recordings are Admin and Sales Managers' only (3CX Q11), whatever the mode.
  listenCallRecordings: false,
};
for (const capability of CAPABILITIES) {
  assert.equal(
    can("MIS", capability, "enforce"),
    MIS_ENFORCED[capability],
    `MIS enforce ${capability}`,
  );
}
assert.equal(can(undefined, "viewSalesData", "enforce"), false, "no role");
assert.equal(can(null, "writeRecords", "enforce"), false, "no role");

// ---------------------------------------------------------------------------------------------
// Pages closed to MIS (enforce only): Kanban, import, Documents, Integrations and every settings
// page but the Audit Log; the Settings hub itself stays.
const CLOSED = [
  "/leads/kanban",
  "/leads/import",
  "/leads/import/history",
  "/documents",
  "/integrations",
  "/integrations/whatsapp",
  "/settings/users-access/team-members",
  "/settings/users-access/roles-permissions",
  "/settings/sales-crm/pipelines",
];
const OPEN = [
  "/settings",
  "/settings/users-access/audit-log",
  "/dashboard",
  "/leads",
  "/leads/123",
  "/leads/kanbanish",
  "/activities",
  "/calls",
  "/reports",
  "/analytics",
  "/logistics",
  "/accounts",
  "/documentsx",
];
for (const path of CLOSED) {
  assert.equal(misPageClosed("MIS", "enforce", path), true, `closed ${path}`);
}
for (const path of OPEN) {
  assert.equal(misPageClosed("MIS", "enforce", path), false, `open ${path}`);
}
for (const path of [...CLOSED, ...OPEN]) {
  assert.equal(misPageClosed("MIS", "shadow", path), false, `shadow ${path}`);
  assert.equal(misPageClosed("MIS", undefined, path), false, `none ${path}`);
  for (const role of USER_ROLES.filter((r) => r !== "MIS")) {
    assert.equal(
      misPageClosed(role, "enforce", path),
      false,
      `${role} ${path}`,
    );
  }
}

console.log("mis-read-only.check: all assertions passed");
