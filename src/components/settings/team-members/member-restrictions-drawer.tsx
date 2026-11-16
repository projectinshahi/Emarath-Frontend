"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, isAbortError } from "@/lib/api-client";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Drawer } from "@/components/ui/Drawer";
import { ErrorState } from "@/components/ui/ErrorState";
import { FormError } from "@/components/ui/FormError";
import { Loading } from "@/components/ui/Loading";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import type { PermissionAction } from "@/lib/module-permissions";
import {
  accessRows,
  type RestrictionScope,
  type UserPermissions,
} from "@/lib/user-permissions";
import {
  capOptions,
  draftChanged,
  draftFrom,
  setCap,
  toggleDeny,
  toRestrictions,
  type RestrictionDraft,
} from "@/lib/user-restriction-draft";
import {
  fetchUserPermissions,
  saveUserRestrictions,
} from "@/services/user-permissions-service";
import { USER_ROLE_LABELS, type UserRole } from "@/services/users-service";

const ACTION_LABELS: Record<PermissionAction, string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  approve: "Approve",
  export: "Export",
};
const SCOPE_LABELS: Record<string, string> = {
  NONE: "None (remove module)",
  ASSIGNED: "Assigned",
  OWN: "Own",
  TEAM: "Team",
  ALL: "All",
};

const grantText = (
  actions: readonly PermissionAction[],
  scope: string | null,
) =>
  actions.length === 0
    ? "None"
    : `${actions.map((a) => ACTION_LABELS[a]).join(", ")} · ${SCOPE_LABELS[scope ?? ""] ?? scope}`;

type Props = {
  member: { id: string; name: string } | null;
  currentUserId: string | null;
  onClose: () => void;
};

/**
 * A member's per-user restrictions (UPR-1, client Q23b): the role's permissions, the stored
 * restrictions that take away from them, and the calculated result. Restrictions are stored, not
 * enforced (`restrictionsEnforced: false`): the member's access today is decided by the route role
 * rules and workflow checks, and the screen never presents the calculated result as applied.
 * Read-only for the Admin's own account (the API refuses it) and for Admin accounts (UPR-ADM open).
 */
export function MemberRestrictionsDrawer({
  member,
  currentUserId,
  onClose,
}: Props) {
  const { toast } = useToast();
  const [reloadToken, setReloadToken] = useState(0);
  const key = member ? `${member.id}:${reloadToken}` : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    access: UserPermissions | null;
  } | null>(null);
  const [draft, setDraft] = useState<RestrictionDraft>({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{
    key: string;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!member || !key) return;
    const controller = new AbortController();
    fetchUserPermissions(member.id, controller.signal)
      .then((result) => {
        setLoaded({ key, access: result });
        setDraft(draftFrom(result));
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoaded({ key, access: null });
      });
    return () => controller.abort();
  }, [member, key]);

  const current = loaded?.key === key ? loaded : null;
  const access = current?.access ?? null;
  const failed = current !== null && current.access === null;
  const error = saveError?.key === key ? saveError.text : null;

  const rows = useMemo(() => (access ? accessRows(access) : []), [access]);
  const storedDraft = useMemo(
    () => (access ? draftFrom(access) : {}),
    [access],
  );
  const changed = access ? draftChanged(access, draft) : false;
  const readOnlyReason = !access
    ? null
    : member?.id === currentUserId
      ? "You can't restrict your own account."
      : access.baseRole === "SUPERADMIN"
        ? "Admin accounts keep full access (ADM-1). Whether an Admin can carry restrictions is an open decision (UPR-ADM)."
        : null;
  const editable = access !== null && readOnlyReason === null;

  const save = useCallback(async () => {
    if (!access || !member || !key) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveUserRestrictions(member.id, toRestrictions(access, draft));
      const fresh = await fetchUserPermissions(member.id);
      setLoaded({ key, access: fresh });
      setDraft(draftFrom(fresh));
      setConfirming(false);
      toast({ title: `${member.name}'s restrictions saved`, tone: "success" });
    } catch (failure) {
      setConfirming(false);
      setSaveError({
        key,
        text:
          failure instanceof ApiError
            ? (failure.messages[0] ?? failure.message)
            : "Could not save these restrictions.",
      });
    } finally {
      setSaving(false);
    }
  }, [access, member, key, draft, toast]);

  const roleLabel = access
    ? (access.role?.name ??
      USER_ROLE_LABELS[access.baseRole as UserRole] ??
      access.baseRole)
    : "";

  return (
    <Drawer
      open={member !== null}
      // The confirm dialog is portalled outside the panel, so a press on it counts as an outside
      // click: the drawer stays open while it (or the save) is pending.
      onClose={saving || confirming ? () => {} : onClose}
      title={member ? `Restrictions: ${member.name}` : "Restrictions"}
      width="max-w-4xl"
      footer={
        <div className="flex items-center justify-between gap-2">
          {editable && access && access.restrictions.length > 0 ? (
            <Button
              variant="secondary"
              onClick={() => setDraft({})}
              disabled={saving}
            >
              Clear All
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable && (
              <Button onClick={() => setConfirming(true)} disabled={!changed}>
                Save Restrictions
              </Button>
            )}
          </div>
        </div>
      }
    >
      {failed ? (
        <ErrorState
          title="Couldn't load access"
          description="This member's permissions could not be loaded."
          onRetry={() => setReloadToken((n) => n + 1)}
        />
      ) : !access ? (
        <Loading label="Loading access" className="py-12" />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <span>Role: {roleLabel}</span>
            {access.role?.builtIn && <Badge tone="info">Built-in</Badge>}
            <Badge tone={access.restrictionsEnforced ? "success" : "warning"}>
              {access.restrictionsEnforced
                ? "Restrictions enforced"
                : "Restrictions not enforced"}
            </Badge>
          </div>

          <Alert tone="info" title="Stored, not enforced">
            Restrictions are saved and audited, but nothing applies them yet.
            Today this member&apos;s access is decided by the route role rules
            and workflow checks; the role permissions are compared in shadow
            mode. &quot;After restrictions&quot; is a calculation only.
          </Alert>
          {readOnlyReason && (
            <Alert tone="neutral" title="Read-only">
              {readOnlyReason}
            </Alert>
          )}
          {error && <FormError>{error}</FormError>}

          {rows.length === 0 ? (
            <p className="text-sm text-ink-muted">
              This member&apos;s role grants no module permissions, so there is
              nothing to restrict.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-control border border-hairline">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-canvas text-left text-xs font-medium text-ink-muted">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      Module
                    </th>
                    <th scope="col" className="px-3 py-2">
                      Role-configured
                    </th>
                    <th scope="col" className="px-3 py-2">
                      Stored restriction
                    </th>
                    <th scope="col" className="px-3 py-2">
                      After restrictions (calculated, not enforced)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const cell = draft[row.module] ?? { deny: [] };
                    const caps = capOptions(row.roleScope);
                    const stored = access.restrictions.find(
                      (r) => r.module === row.module,
                    );
                    const dirty =
                      JSON.stringify(
                        toRestrictions(access, { [row.module]: cell }),
                      ) !==
                      JSON.stringify(
                        toRestrictions(access, {
                          [row.module]: storedDraft[row.module] ?? { deny: [] },
                        }),
                      );
                    return (
                      <tr
                        key={row.module}
                        className="border-t border-hairline align-top"
                      >
                        <th
                          scope="row"
                          className="px-3 py-2 text-left font-medium text-ink"
                        >
                          {row.label}
                        </th>
                        <td className="px-3 py-2 text-ink">
                          {grantText(row.roleActions, row.roleScope)}
                        </td>
                        <td className="px-3 py-2">
                          {editable ? (
                            <div className="flex flex-col gap-2">
                              <div className="flex flex-wrap gap-x-3 gap-y-1">
                                {row.roleActions.map((a) => (
                                  <label
                                    key={a}
                                    className="flex items-center gap-1.5 text-ink"
                                  >
                                    <Checkbox
                                      aria-label={`${row.label}: deny ${ACTION_LABELS[a]}`}
                                      checked={cell.deny.includes(a)}
                                      disabled={saving}
                                      onChange={() =>
                                        setDraft((d) =>
                                          toggleDeny(d, row.module, a),
                                        )
                                      }
                                    />
                                    Deny {ACTION_LABELS[a]}
                                  </label>
                                ))}
                              </div>
                              <Select
                                size="sm"
                                aria-label={`${row.label}: scope cap`}
                                value={cell.maxScope ?? ""}
                                disabled={saving}
                                options={[
                                  { value: "", label: "Keep the role's scope" },
                                  ...caps.map((s) => ({
                                    value: s,
                                    label: `At most: ${SCOPE_LABELS[s]}`,
                                  })),
                                ]}
                                onChange={(e) =>
                                  setDraft((d) =>
                                    setCap(
                                      d,
                                      row.module,
                                      (e.target.value || undefined) as
                                        RestrictionScope | undefined,
                                    ),
                                  )
                                }
                              />
                            </div>
                          ) : stored ? (
                            <span className="text-ink">
                              {[
                                stored.deny.length > 0
                                  ? `Deny ${stored.deny.map((a) => ACTION_LABELS[a]).join(", ")}`
                                  : null,
                                stored.maxScope
                                  ? `At most: ${SCOPE_LABELS[stored.maxScope]}`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          ) : (
                            <span className="text-ink-muted">None</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-ink-muted">
                          {dirty
                            ? "Save to recalculate"
                            : grantText(
                                row.effectiveActions,
                                row.effectiveScope,
                              )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        busy={saving}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
        title="Save restrictions?"
        description={`${member?.name ?? "This member"}'s stored restrictions will be replaced and the change recorded in the audit log. Restrictions are not enforced yet, so this changes no one's access today.`}
        confirmLabel="Save Restrictions"
        tone="brand"
      />
    </Drawer>
  );
}
