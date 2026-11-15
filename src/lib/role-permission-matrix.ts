/**
 * The role permission matrix (B2A / ADR-0102) as `GET /api/roles/:id/permissions` reports it, and
 * the editing rules the screen shows before saving. The backend applies the same rules and decides;
 * these only explain a refusal early. Grants are checked in `shadow` (logged, not refused), so the
 * screen never presents them as enforced.
 */
export const MATRIX_ACTIONS = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "export",
] as const;
export type MatrixAction = (typeof MATRIX_ACTIONS)[number];
export type MatrixScope = "ASSIGNED" | "OWN" | "TEAM" | "ALL";

export type RoleGrantCell = { actions: MatrixAction[]; scope: MatrixScope };

export type RolePermissionModule = {
  module: string;
  label: string;
  inClientSpec: boolean;
  offeredActions: MatrixAction[];
  offeredScopes: MatrixScope[];
  granted: RoleGrantCell | null;
  baseDefault: RoleGrantCell | null;
  openDecisions: string | null;
};

export type RolePermissions = {
  role: { id: string; name: string; builtIn: boolean; baseRole: string };
  source: "ROLE_GRANTS" | "DEFAULTS_NO_GRANTS";
  editable: boolean;
  readOnlyReason: string | null;
  permissionEnforcement: "shadow" | "enforce";
  modules: RolePermissionModule[];
};

export type MatrixDraft = Record<string, RoleGrantCell>;

export const rolePermissionsPath = (id: string) => `/roles/${id}/permissions`;

/** Narrowest first, as the backend orders them. */
const SCOPE_WIDTH: Record<MatrixScope, number> = {
  ASSIGNED: 1,
  OWN: 2,
  TEAM: 3,
  ALL: 4,
};

const EXPORT_ONLY_MODULE = "data-import-export";

const inOrder = (actions: readonly MatrixAction[]): MatrixAction[] =>
  MATRIX_ACTIONS.filter((a) => actions.includes(a));

/** The editable copy of what the role grants today. A module with no grant starts empty. */
export function draftFrom(view: RolePermissions): MatrixDraft {
  return Object.fromEntries(
    view.modules.map((m) => [
      m.module,
      {
        actions: inOrder(m.granted?.actions ?? []),
        scope: m.granted?.scope ?? m.baseDefault?.scope ?? m.offeredScopes[0],
      },
    ]),
  );
}

/** Whether `action` may be ticked: the module offers it and, for a custom role, the base role holds it. */
export function actionAllowed(m: RolePermissionModule, action: MatrixAction) {
  return (
    m.offeredActions.includes(action) &&
    (m.baseDefault?.actions.includes(action) ?? false)
  );
}

/** The scopes a custom role may pick: offered by the module and no wider than the base role's. */
export function scopeOptions(m: RolePermissionModule): MatrixScope[] {
  const cap = m.baseDefault?.scope;
  if (!cap) return [];
  return m.offeredScopes.filter((s) => SCOPE_WIDTH[s] <= SCOPE_WIDTH[cap]);
}

export function toggleAction(
  draft: MatrixDraft,
  module: string,
  action: MatrixAction,
): MatrixDraft {
  const cell = draft[module];
  const has = cell.actions.includes(action);
  const actions = has
    ? cell.actions.filter((a) => a !== action)
    : inOrder([...cell.actions, action]);
  return { ...draft, [module]: { ...cell, actions } };
}

/** Why a module's draft cannot be saved, or null. A module with no action simply grants nothing. */
export function cellProblem(
  m: RolePermissionModule,
  cell: RoleGrantCell,
): string | null {
  if (cell.actions.length === 0) return null;
  const extra = cell.actions.filter((a) => !actionAllowed(m, a));
  if (extra.length > 0) return `${extra.join(", ")} goes beyond the base role`;
  const exportOnly =
    m.module === EXPORT_ONLY_MODULE &&
    cell.actions.every((a) => a === "export");
  if (!cell.actions.includes("view") && !exportOnly) {
    return "View is required for any other action";
  }
  if (!scopeOptions(m).includes(cell.scope)) {
    return `The ${cell.scope} scope is not available here`;
  }
  return null;
}

const sameCell = (a: RoleGrantCell | null, b: RoleGrantCell | null) =>
  (a?.actions.length ?? 0) === 0 && (b?.actions.length ?? 0) === 0
    ? true
    : a !== null &&
      b !== null &&
      a.scope === b.scope &&
      a.actions.join() === inOrder(b.actions).join();

/** The modules whose draft differs from what the role grants today. */
export function changedModules(
  view: RolePermissions,
  draft: MatrixDraft,
): string[] {
  return view.modules
    .filter((m) => !sameCell(m.granted, draft[m.module]))
    .map((m) => m.module);
}

/** The body for `PUT /api/roles/:id/permissions`: every module that keeps at least one action. */
export function toGrants(view: RolePermissions, draft: MatrixDraft) {
  return view.modules
    .map((m) => ({ module: m.module, ...draft[m.module] }))
    .filter((g) => g.actions.length > 0);
}
