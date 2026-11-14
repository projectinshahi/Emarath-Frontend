import { apiPost } from "@/lib/api-client";
import type { UserRole } from "@/constants/roles";
import type { SessionPermissions } from "@/lib/module-permissions";
import type { PermissionMode } from "@/constants/permissions";

/**
 * The authentication client (AUTH-01.6 foundation). Thin typed wrappers over the auth
 * endpoints built in AUTH-01.2/01.3/01.5. Tokens are set and cleared by the server as
 * HttpOnly cookies — nothing here reads or stores a token; these calls only send the
 * cookies (the api-client uses `credentials: "include"`) and return the user profile.
 */

/** The signed-in user profile the auth endpoints return (never includes secrets). */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  /** Backend `UserRole` value; drives role-based visibility (AUTH-02.2). */
  role: UserRole;
  /**
   * Module permissions (B2A / ADR-0102). Optional: a backend before B2A sends none, and holding
   * none means nothing. Presentation only — the server enforces.
   */
  permissions?: SessionPermissions;
  /**
   * The coordinated permission mode (P1). Absent from a backend before R1, which reads as
   * shadow: only `enforce` changes what MIS is shown (`can` in constants/permissions).
   */
  permissionMode?: PermissionMode;
}

interface SessionResponse {
  user: AuthUser;
}

/** Verifies credentials; on success the backend sets the session cookies (AUTH-01.2). */
export async function login(
  credentials: { email: string; password: string },
  signal?: AbortSignal,
): Promise<AuthUser> {
  const { user } = await apiPost<SessionResponse>(
    "/auth/login",
    credentials,
    signal,
  );
  return user;
}

/**
 * Silently renews the session from the refresh cookie (AUTH-01.3) and returns the current
 * user. Used to restore a session on app load: the access cookie is short-lived, so a
 * reload relies on the long-lived refresh cookie to mint a fresh one. Throws `ApiError`
 * (401) when there is no valid session — the caller reads that as "not logged in".
 *
 * Tabs take turns. Each refresh spends the presented token, and one presented after it was spent
 * looks stolen, so the server ends the session in every tab. Two tabs opened together share the
 * cookie: under a lock, the second sends the token the first has just rotated in. A browser
 * without Web Locks refreshes as before.
 */
export async function fetchSession(signal?: AbortSignal): Promise<AuthUser> {
  const refresh = async (): Promise<AuthUser> => {
    const { user } = await apiPost<SessionResponse>(
      "/auth/refresh",
      {},
      signal,
    );
    return user;
  };
  return typeof navigator !== "undefined" && navigator.locks
    ? navigator.locks.request("emarath-session-refresh", { signal }, refresh)
    : refresh();
}

/** Ends the session server-side and clears the cookies (AUTH-01.5). Idempotent. */
export async function logout(signal?: AbortSignal): Promise<void> {
  await apiPost<{ success: true }>("/auth/logout", {}, signal);
}

/**
 * Requests a password-reset link (AUTH-03.1). Resolves with the same generic success
 * whether or not the email is registered — the caller must not infer account existence
 * from the outcome (AC2). Rejects only on a transport/server failure.
 */
export async function requestPasswordReset(
  email: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiPost<{ success: true }>("/auth/forgot-password", { email }, signal);
}

/**
 * Sets a new password from a reset link (AUTH-03.1). Throws `ApiError` when the token is
 * invalid/expired/used (401) or the password fails the strength rule (400), so the form
 * can show why.
 */
export async function resetPassword(
  token: string,
  password: string,
  signal?: AbortSignal,
): Promise<void> {
  await apiPost<{ success: true }>(
    "/auth/reset-password",
    { token, password },
    signal,
  );
}
