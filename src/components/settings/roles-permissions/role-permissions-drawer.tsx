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
import { Tooltip } from "@/components/ui/Tooltip";
import { useToast } from "@/components/ui/Toast";
import {
  actionAllowed,
  cellProblem,
  changedModules,
  draftFrom,
  MATRIX_ACTIONS,
  scopeOptions,
  toGrants,
  toggleAction,
  type MatrixDraft,
  type MatrixScope,
  type RolePermissions,
} from "@/lib/role-permission-matrix";
import {
  fetchRolePermissions,
  saveRolePermissions,
} from "@/services/roles-service";
import { USER_ROLE_LABELS, type UserRole } from "@/services/users-service";

const ACTION_LABELS: Record<(typeof MATRIX_ACTIONS)[number], string> = {
  view: "View",
  create: "Create",
  edit: "Edit",
  delete: "Delete",
  approve: "Approve",
  export: "Export",
};

const SCOPE_LABELS: Record<MatrixScope, string> = {
  ASSIGNED: "Assigned",
  OWN: "Own",
  TEAM: "Team",
  ALL: "All",
};

type Props = {
  role: { id: string; name: string } | null;
  onClose: () => void;
};

/**
 * A role's permission matrix (B2A / ADR-0102): the 12 client modules plus Documents, each action
 * and the data scope. Custom roles are editable up to their base role's grants (O4); built-in and
 * Admin-based roles are read-only, with the reason the API gives. Grants are checked in `shadow`:
 * logged, never refused. The route role rules keep deciding access, and the screen says so.
 */
export function RolePermissionsDrawer({ role, onClose }: Props) {
  const { toast } = useToast();
  const [reloadToken, setReloadToken] = useState(0);
  // Everything loaded is keyed by role and reload, so opening another role (or retrying) shows
  // the loading state without resetting state inside the effect.
  const key = role ? `${role.id}:${reloadToken}` : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    view: RolePermissions | null;
  } | null>(null);
  const [draft, setDraft] = useState<MatrixDraft>({});
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<{
    key: string;
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!role || !key) return;
    const controller = new AbortController();
    fetchRolePermissions(role.id, controller.signal)
      .then((result) => {
        setLoaded({ key, view: result });
        setDraft(draftFrom(result));
      })
      .catch((error: unknown) => {
        if (!isAbortError(error)) setLoaded({ key, view: null });
      });
    return () => controller.abort();
  }, [role, key]);

  const current = loaded?.key === key ? loaded : null;
  const view = current?.view ?? null;
  const failed = current !== null && current.view === null;
  const error = saveError?.key === key ? saveError.text : null;

  const changed = useMemo(
    () => (view ? changedModules(view, draft) : []),
    [view, draft],
  );
  const problems = useMemo(
    () =>
      view
        ? view.modules
            .map((m) => ({ m, problem: cellProblem(m, draft[m.module]) }))
            .filter((x) => x.problem !== null)
        : [],
    [view, draft],
  );
  const grants = view ? toGrants(view, draft) : [];
  const canSave =
    !!view?.editable &&
    changed.length > 0 &&
    problems.length === 0 &&
    grants.length > 0;

  const save = useCallback(async () => {
    if (!view || !role || !key) return;
    setSaving(true);
    setSaveError(null);
    try {
      const saved = await saveRolePermissions(role.id, toGrants(view, draft));
      setLoaded({ key, view: saved });
      setDraft(draftFrom(saved));
      setConfirming(false);
      toast({ title: `${role.name} permissions saved`, tone: "success" });
    } catch (failure) {
      setConfirming(false);
      setSaveError({
        key,
        text:
          failure instanceof ApiError
            ? (failure.messages[0] ?? failure.message)
            : "Could not save these permissions.",
      });
    } finally {
      setSaving(false);
    }
  }, [view, role, key, draft, toast]);

  const editable = !!view?.editable;
  const baseLabel = view
    ? (USER_ROLE_LABELS[view.role.baseRole as UserRole] ?? view.role.baseRole)
    : "";

  return (
    <Drawer
      open={role !== null}
      // The confirm dialog is portalled outside the panel, so a press on it counts as an outside
      // click: the drawer stays open while it (or the save) is pending.
      onClose={saving || confirming ? () => {} : onClose}
      title={role ? `Permissions: ${role.name}` : "Permissions"}
      width="max-w-4xl"
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-ink-muted">
            {editable && changed.length > 0
              ? `${changed.length} module${changed.length === 1 ? "" : "s"} changed`
              : ""}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable && (
              <Button onClick={() => setConfirming(true)} disabled={!canSave}>
                Save Permissions
              </Button>
            )}
          </div>
        </div>
      }
    >
      {failed ? (
        <ErrorState
          title="Couldn't load permissions"
          description="The role's permissions could not be loaded."
          onRetry={() => setReloadToken((n) => n + 1)}
        />
      ) : !view ? (
        <Loading label="Loading permissions" className="py-12" />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
            <Badge tone={view.role.builtIn ? "info" : "neutral"}>
              {view.role.builtIn ? "Built-in" : "Custom"}
            </Badge>
            <span>Base role: {baseLabel}</span>
          </div>

          <Alert tone="info" title="Recorded, not enforced (shadow mode)">
            These permissions are compared with every request and differences
            are logged, but nothing is refused because of them. The existing
            route role rules and workflow checks decide access today. Scope is
            configuration only: data visibility follows the existing role rules.
          </Alert>

          {!editable && view.readOnlyReason && (
            <Alert tone="neutral" title="Read-only">
              {view.readOnlyReason}
            </Alert>
          )}
          {view.source === "DEFAULTS_NO_GRANTS" && (
            <Alert tone="warning" title="No permissions stored">
              Members of this role resolve to the {baseLabel} defaults shown
              below.
            </Alert>
          )}
          {editable && (
            <p className="text-sm text-ink-muted">
              A custom role can hold at most what its base role holds, and keeps
              at least one permission. Disabled boxes are beyond the base role.
            </p>
          )}
          {error && <FormError>{error}</FormError>}

          <div className="overflow-x-auto rounded-control border border-hairline">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-canvas text-left text-xs font-medium text-ink-muted">
                <tr>
                  <th scope="col" className="px-3 py-2">
                    Module
                  </th>
                  {MATRIX_ACTIONS.map((a) => (
                    <th key={a} scope="col" className="px-2 py-2 text-center">
                      {ACTION_LABELS[a]}
                    </th>
                  ))}
                  <th scope="col" className="px-3 py-2">
                    Scope
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.modules.map((m) => {
                  const cell = draft[m.module];
                  const problem = cellProblem(m, cell);
                  const options = scopeOptions(m);
                  return (
                    <tr
                      key={m.module}
                      className="border-t border-hairline align-top"
                    >
                      <th
                        scope="row"
                        className="px-3 py-2 text-left font-medium text-ink"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {m.label}
                          {m.openDecisions && (
                            <Tooltip content={m.openDecisions} portal>
                              <span
                                tabIndex={0}
                                className="focus-ring rounded-control"
                              >
                                <Badge tone="warning">HOLD</Badge>
                              </span>
                            </Tooltip>
                          )}
                        </div>
                        {!m.inClientSpec && (
                          <div className="text-xs font-normal text-ink-muted">
                            Not in the client matrix
                          </div>
                        )}
                        {problem && (
                          <div className="text-xs font-normal text-danger">
                            {problem}
                          </div>
                        )}
                      </th>
                      {MATRIX_ACTIONS.map((a) => {
                        const offered = m.offeredActions.includes(a);
                        if (!offered) {
                          return (
                            <td
                              key={a}
                              className="px-2 py-2 text-center text-ink-muted"
                            >
                              <span
                                aria-label={`${ACTION_LABELS[a]} not offered`}
                              >
                                —
                              </span>
                            </td>
                          );
                        }
                        const allowed = editable && actionAllowed(m, a);
                        return (
                          <td key={a} className="px-2 py-2 text-center">
                            <Checkbox
                              aria-label={`${m.label} ${ACTION_LABELS[a]}`}
                              checked={cell.actions.includes(a)}
                              disabled={!allowed || saving}
                              onChange={() =>
                                setDraft((d) => toggleAction(d, m.module, a))
                              }
                            />
                          </td>
                        );
                      })}
                      <td className="px-3 py-2">
                        {editable &&
                        cell.actions.length > 0 &&
                        options.length > 0 ? (
                          <Select
                            size="sm"
                            aria-label={`${m.label} scope`}
                            value={cell.scope}
                            disabled={saving}
                            options={options.map((s) => ({
                              value: s,
                              label: SCOPE_LABELS[s],
                            }))}
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                [m.module]: {
                                  ...d[m.module],
                                  scope: e.target.value as MatrixScope,
                                },
                              }))
                            }
                          />
                        ) : (
                          <span className="text-ink-muted">
                            {cell.actions.length > 0
                              ? SCOPE_LABELS[cell.scope]
                              : "None"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        busy={saving}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void save()}
        title="Save permissions?"
        description={`${changed.length} module${changed.length === 1 ? "" : "s"} of ${role?.name ?? "this role"} will change. The change is recorded in the audit log. In shadow mode it changes no one's access today.`}
        confirmLabel="Save Permissions"
        tone="brand"
      />
    </Drawer>
  );
}
