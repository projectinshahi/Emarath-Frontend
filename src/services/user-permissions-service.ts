import { apiGet, apiPut } from "@/lib/api-client";
import {
  userPermissionsPath,
  userRestrictionsPath,
  type UserPermissions,
  type UserRestriction,
} from "@/lib/user-permissions";

/** A member's role grants, restrictions and what they would leave (UPR-1). Admin only. */
export function fetchUserPermissions(
  id: string,
  signal?: AbortSignal,
): Promise<UserPermissions> {
  return apiGet<UserPermissions>(userPermissionsPath(id), undefined, signal);
}

/** Replaces the member's restrictions; the server refuses anything but a reduction. */
export function saveUserRestrictions(
  id: string,
  restrictions: UserRestriction[],
): Promise<{ restrictions: UserRestriction[] }> {
  return apiPut<{ restrictions: UserRestriction[] }>(userRestrictionsPath(id), {
    restrictions,
  });
}
