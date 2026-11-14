"use client";

import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { IconLogout } from "@tabler/icons-react";
import { NAV_ITEMS, matchNavItem } from "@/constants/navigation";
import { can } from "@/constants/permissions";
import { useAuth } from "@/components/auth/auth-context";
import { BrandMark } from "./brand-mark";
import { SidebarNavLink } from "./sidebar-nav-link";
import { SidebarToggle } from "./sidebar-toggle";
import {
  SIDEBAR_ROW_CLASS,
  SIDEBAR_ROW_IDLE,
  SidebarRowIcon,
  SidebarRowLabel,
  SidebarRowTooltip,
} from "./sidebar-row";

type SidebarProps = {
  collapsed: boolean;
  onToggle: () => void;
};

/**
 * 230px expanded, 88px collapsed, #363937. A 92px brand block with the logo centred in
 * it and a 9px gap below it, then the nav: a flex column
 * whose 11 rows (10 destinations + Logout) are each a FIXED 60px (--spacing-nav-item), the
 * height measured from Workpex's active nav row. Workpex keeps a constant row height and lets
 * the rail end with dead space below the last item rather than stretching rows to fill — so
 * Logout is the last row of that constant-height list, never bottom-pinned, and any leftover
 * height sits empty below it, matching Workpex. On a short viewport the fixed rows overflow and
 * the nav scrolls.
 *
 * It is a flex sibling of the content column rather than `position: fixed`, so it
 * reserves its own width and can never overlap the content.
 *
 * Below `lg` it stays in the collapsed rail form. That reuses a state Workpex
 * actually has instead of inventing a mobile drawer no screenshot shows.
 */
export function Sidebar({ collapsed, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const activeHref = matchNavItem(pathname)?.href;
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  // Sign out through the shared AuthProvider: it revokes the session server-side (/auth/logout,
  // AUTH-01.5) and clears the in-memory session in its own `finally`, so the local state is gone
  // even if the network call fails. We then `replace` to /login so the protected page cannot be
  // reached with Back (RequireAuth also guards it once the session is cleared). The pending flag
  // blocks a double sign-out; we never reset it because the redirect unmounts this component.
  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // logout() already cleared local state; a failed request must not trap the user.
    } finally {
      router.replace("/login");
    }
  };

  // Role-driven visibility (AUTH-02.2): an item shows unless it declares a capability the
  // caller lacks. Only the sales modules are gated, away from the post-sale roles
  // (ADR-0084); every sales role still sees the full menu.
  const items = NAV_ITEMS.filter(
    (item) =>
      !item.requires || can(user?.role, item.requires, user?.permissionMode),
  );

  return (
    <aside
      className={`relative flex shrink-0 flex-col overflow-hidden bg-sidebar transition-[width] duration-(--duration-shell) ease-shell ${
        collapsed ? "w-sidebar-collapsed" : "w-sidebar-collapsed lg:w-sidebar"
      }`}
    >
      <div className="flex h-brand-block shrink-0 items-center pl-brand-inset">
        <BrandMark collapsed={collapsed} />
      </div>

      {/* `pt-brand-gap` is the 9px the reference leaves between the brand block and
          the first nav row (8 at this density). Padding on the nav rather than a
          margin so it scrolls away with the rows on a short viewport instead of
          holding a gap above a scrolled list. */}
      <nav
        aria-label="Main"
        className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto scrollbar-none pt-brand-gap pb-4"
      >
        {items.map((item) => (
          <SidebarNavLink
            key={item.href}
            label={item.label}
            href={item.href}
            icon={item.href === activeHref ? item.activeIcon : item.icon}
            active={item.href === activeHref}
            collapsed={collapsed}
          />
        ))}

        {/* Sign-out is the last row of the same nav flow — an equal flex-grow row directly
            after Settings, sharing the height like every other item, never bottom-pinned. */}
        <SidebarRowTooltip label="Logout" collapsed={collapsed}>
          <button
            type="button"
            aria-label="Logout"
            onClick={handleLogout}
            disabled={loggingOut}
            aria-busy={loggingOut}
            className={`${SIDEBAR_ROW_CLASS} w-full ${SIDEBAR_ROW_IDLE} disabled:cursor-not-allowed`}
          >
            <SidebarRowIcon icon={IconLogout} />
            <SidebarRowLabel collapsed={collapsed}>Logout</SidebarRowLabel>
          </button>
        </SidebarRowTooltip>
      </nav>

      <SidebarToggle collapsed={collapsed} onToggle={onToggle} />
    </aside>
  );
}
