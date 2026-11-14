/** What the Role choices need of a named role (`NamedRole` in users-service). */
export interface RoleChoice {
  id: string;
  /** False while the server refuses giving the role to an account (RA-1); absent = assignable. */
  assignable?: boolean;
}

/**
 * The member wizard's Role choices (RA-1): every role the server lets an account be given, plus
 * the role the member is already saved with, so an existing member keeps theirs. The server
 * refuses a held role on its own; this only stops the wizard offering one. The pipeline wizard
 * lists every role, held ones included, and does not use this.
 */
export function assignableRoleOptions<T extends RoleChoice>(
  roles: readonly T[],
  savedRoleId: string | null,
): T[] {
  return roles.filter(
    (role) => role.assignable !== false || role.id === savedRoleId,
  );
}
