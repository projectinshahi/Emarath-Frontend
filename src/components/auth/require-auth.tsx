"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-context";
import { AuthSplash } from "@/components/auth/auth-splash";
import { misPageClosed } from "@/constants/permissions";

/**
 * Route guard for the `(app)` group (AUTH-01.6 Phase 3). Renders the shell only when a
 * session exists: while the initial check runs it shows the splash (so the shell never
 * flashes), and an unauthenticated visitor is redirected to /login. Reuses the shared
 * AuthProvider — no auth logic is duplicated here.
 */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  // A typed URL outside MIS's read-only access goes to its home (R1, enforce mode only).
  const closed = misPageClosed(user?.role, user?.permissionMode, pathname);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login");
    } else if (closed) {
      router.replace("/dashboard");
    }
  }, [status, closed, router]);

  if (status !== "authenticated" || closed) {
    return <AuthSplash />;
  }

  return <>{children}</>;
}
