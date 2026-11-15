import type {
  PermissionAction,
  PermissionModule,
  SessionPermissions,
} from "./module-permissions";

/**
 * A team member's access as `GET /api/users/:id/permissions` reports it (UPR-1): the role's
 * grants, the member's restrictions (which only take away), and what would be left. Restrictions
 * are stored but not enforced yet (`restrictionsEnforced: false`): the member's access today is
 * `roleGrants`. Presentation only; the backend decides access.
 */
export type RestrictionScope = "NONE" | "ASSIGNED" | "OWN" | "TEAM" | "ALL";

export type UserRestriction = {
  module: PermissionModule;
  deny: PermissionAction[];
  maxScope?: RestrictionScope;
};

export type UserPermissions = {
  baseRole: string;
  role: { id: string; name: string; builtIn: boolean } | null;
  roleGrants: SessionPermissions;
  restrictions: UserRestriction[];
  effective: SessionPermissions;
  restrictionsEnforced: boolean;
};

export const userPermissionsPath = (id: string) => `/users/${id}/permissions`;
export const userRestrictionsPath = (id: string) => `/users/${id}/restrictions`;

/** The modules in the order the client's matrix lists them, with their labels. */
export const PERMISSION_MODULE_LABELS: readonly [PermissionModule, string][] = [
  ["dashboard", "Dashboard"],
  ["leads", "Leads"],
  ["customers", "Customers"],
  ["orders", "Orders"],
  ["dispatch", "Dispatch / Shipments"],
  ["qc", "QC / Inspection"],
  ["payments", "Payments"],
  ["reports", "Reports"],
  ["data-import-export", "Data Import / Export"],
  ["user-management", "User & Role Management"],
  ["system-settings", "System Settings"],
  ["audit-logs", "Audit Logs"],
  ["documents", "Documents"],
];

/** One module of a member's access, ready for a table row. */
export type AccessRow = {
  module: PermissionModule;
  label: string;
  /** What the role grants. */
  roleActions: readonly PermissionAction[];
  roleScope: string | null;
  /** What a restriction takes away from that (never more than the role holds). */
  removed: PermissionAction[];
  /** What would be left; empty when the module is removed. */
  effectiveActions: readonly PermissionAction[];
  effectiveScope: string | null;
  restricted: boolean;
};

/**
 * The member's access module by module, every module the role grants or a restriction names.
 * `removed` is computed from the two server answers, so it can only list actions the role held.
 */
export function accessRows(access: UserPermissions): AccessRow[] {
  const restricted = new Set(access.restrictions.map((r) => r.module));
  return PERMISSION_MODULE_LABELS.filter(
    ([module]) => access.roleGrants[module] || restricted.has(module),
  ).map(([module, label]) => {
    const role = access.roleGrants[module];
    const left = access.effective[module];
    const roleActions = role?.actions ?? [];
    const effectiveActions = left?.actions ?? [];
    return {
      module,
      label,
      roleActions,
      roleScope: role?.scope ?? null,
      removed: roleActions.filter((a) => !effectiveActions.includes(a)),
      effectiveActions,
      effectiveScope: left?.scope ?? null,
      restricted:
        restricted.has(module) &&
        (roleActions.length !== effectiveActions.length ||
          role?.scope !== left?.scope),
    };
  });
}
