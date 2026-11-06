"use client";

import { useCallback } from "react";
import { useAuth } from "@/components/auth/auth-context";
import {
  hasPermission,
  type PermissionAction,
  type PermissionModule,
} from "@/lib/module-permissions";

/**
 * `can(module, action)` against the signed-in session's permissions (B2A / ADR-0102), for example
 * `can("leads", "view")` or `can("orders", "approve")`. Presentation only — the backend enforces.
 * Not yet used by any screen: existing visibility is unchanged until a later phase adopts it.
 */
export function usePermissions(): {
  can: (module: PermissionModule, action: PermissionAction) => boolean;
} {
  const { user } = useAuth();
  const permissions = user?.permissions;
  const can = useCallback(
    (module: PermissionModule, action: PermissionAction) =>
      hasPermission(permissions, module, action),
    [permissions],
  );
  return { can };
}
