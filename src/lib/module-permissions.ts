/**
 * Module permissions (client "CRM Users and Permissions", B2A / ADR-0102): what the signed-in
 * account may do, module by module, as the session returns it. Mirrors the backend catalogue
 * (`emarath-backend/src/permissions/permission-catalogue.ts`); keep the two in step.
 *
 * Presentation only. The backend re-reads permissions on every request and enforces them; nothing
 * here is a security boundary. During B2A no screen reads these yet — existing visibility still
 * follows `can(role, capability)` in `constants/permissions.ts`.
 */
export type PermissionModule =
  | "dashboard"
  | "leads"
  | "customers"
  | "orders"
  | "dispatch"
  | "qc"
  | "payments"
  | "reports"
  | "data-import-export"
  | "user-management"
  | "system-settings"
  | "audit-logs"
  | "documents";

export type PermissionAction =
  "view" | "create" | "edit" | "delete" | "approve" | "export";

export type PermissionScope = "OWN" | "TEAM" | "ASSIGNED" | "ALL";

/** The session's permissions: a module that is absent grants nothing. */
export type SessionPermissions = Partial<
  Record<
    PermissionModule,
    { actions: readonly PermissionAction[]; scope: PermissionScope }
  >
>;

/** True when the session holds the action on the module. No permissions hold nothing (fail closed). */
export function hasPermission(
  permissions: SessionPermissions | null | undefined,
  module: PermissionModule,
  action: PermissionAction,
): boolean {
  return permissions?.[module]?.actions.includes(action) ?? false;
}
