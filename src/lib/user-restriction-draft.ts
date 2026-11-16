import type { PermissionAction, PermissionModule } from "./module-permissions";
import type {
  RestrictionScope,
  UserPermissions,
  UserRestriction,
} from "./user-permissions";

/**
 * Editing a member's restrictions (UPR-1): each one only takes away from what the role grants,
 * either actions or a narrower scope (NONE removes the module). The server checks the same rules
 * and computes what is left; restrictions are stored, not enforced, until the resolver reads them.
 */
export type RestrictionDraft = Partial<
  Record<
    PermissionModule,
    { deny: PermissionAction[]; maxScope?: RestrictionScope }
  >
>;

const ORDER: PermissionAction[] = [
  "view",
  "create",
  "edit",
  "delete",
  "approve",
  "export",
];
const WIDTH: Record<RestrictionScope, number> = {
  NONE: 0,
  ASSIGNED: 1,
  OWN: 2,
  TEAM: 3,
  ALL: 4,
};

export function draftFrom(access: UserPermissions): RestrictionDraft {
  return Object.fromEntries(
    access.restrictions.map((r) => [
      r.module,
      { deny: [...r.deny], ...(r.maxScope ? { maxScope: r.maxScope } : {}) },
    ]),
  );
}

/** The caps a restriction may set on a module whose role scope is `roleScope`: strictly narrower, or NONE. */
export function capOptions(roleScope: string | null): RestrictionScope[] {
  if (!roleScope || !(roleScope in WIDTH)) return ["NONE"];
  const width = WIDTH[roleScope as RestrictionScope];
  return (Object.keys(WIDTH) as RestrictionScope[]).filter(
    (s) => WIDTH[s] < width,
  );
}

export function toggleDeny(
  draft: RestrictionDraft,
  module: PermissionModule,
  action: PermissionAction,
): RestrictionDraft {
  const cell = draft[module] ?? { deny: [] };
  const deny = cell.deny.includes(action)
    ? cell.deny.filter((a) => a !== action)
    : ORDER.filter((a) => a === action || cell.deny.includes(a));
  return { ...draft, [module]: { ...cell, deny } };
}

export function setCap(
  draft: RestrictionDraft,
  module: PermissionModule,
  maxScope: RestrictionScope | undefined,
): RestrictionDraft {
  const cell = draft[module] ?? { deny: [] };
  const next = { deny: cell.deny, ...(maxScope ? { maxScope } : {}) };
  return { ...draft, [module]: next };
}

/** The body for `PUT /api/users/:id/restrictions`: only modules that take something the role grants. */
export function toRestrictions(
  access: UserPermissions,
  draft: RestrictionDraft,
): UserRestriction[] {
  const out: UserRestriction[] = [];
  for (const [module, cell] of Object.entries(draft) as [
    PermissionModule,
    { deny: PermissionAction[]; maxScope?: RestrictionScope },
  ][]) {
    const held = access.roleGrants[module]?.actions ?? [];
    const deny = ORDER.filter((a) => cell.deny.includes(a) && held.includes(a));
    if (deny.length === 0 && !cell.maxScope) continue;
    out.push({
      module,
      deny,
      ...(cell.maxScope ? { maxScope: cell.maxScope } : {}),
    });
  }
  return out.sort((a, b) => a.module.localeCompare(b.module));
}

/** Whether the draft would save a different set from the one stored. */
export function draftChanged(
  access: UserPermissions,
  draft: RestrictionDraft,
): boolean {
  const key = (list: UserRestriction[]) =>
    JSON.stringify(
      [...list]
        .map((r) => ({
          module: r.module,
          deny: ORDER.filter((a) => r.deny.includes(a)),
          maxScope: r.maxScope ?? null,
        }))
        .sort((a, b) => a.module.localeCompare(b.module)),
    );
  return key(toRestrictions(access, draft)) !== key(access.restrictions);
}
