"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { IconCheck, IconLoader2 } from "@tabler/icons-react";
import {
  AnchoredLayer,
  type AnchoredLayerCloseReason,
} from "@/components/ui/AnchoredLayer";
import { cn } from "@/lib/cn";
import { orderLockReason } from "@/lib/logistics-orders";
import { stageColorClasses } from "@/lib/stage-palette";
import { useStages } from "@/components/stages/stages-context";
import type { LeadListItem } from "@/services/leads-service";
import { fetchStages, type Stage } from "@/services/stages-service";

/**
 * The Lead Status badge (LEAD-11.1). A colour-coded pill whose colour and catalogue
 * come from the canonical stage source (`useStages`, KAN-05.2) — the same source the
 * board reads, so list and board can never drift.
 *
 * `lead-status.mp4` reveals the badge is also an inline editor: clicking it opens a
 * colour-swatched dropdown of the whole stage catalogue, and picking a status
 * changes it. The dropdown/click-flow/swatches/hover are captured there; the save
 * flow (loading, optimistic, success/error) is NOT — so it is a documented fallback
 * (ADR-0015): optimistic badge update + the LEAD-10.1 set-status API + a toast,
 * wired through `LeadStatusProvider`. Requires a `StagesProvider` above it.
 */

type StatusContextValue = {
  onChange: (lead: LeadListItem, status: string) => void;
  /** The lead whose status change is in flight — drives the badge's pending state. */
  pendingId: string | null;
};

const StatusContext = createContext<StatusContextValue | null>(null);

/**
 * Supplies the inline status-change handler and pending state to every badge. `null` leaves every
 * badge display-only (a read-only viewer, R1).
 */
export function LeadStatusProvider({
  value,
  children,
}: {
  value: StatusContextValue | null;
  children: ReactNode;
}) {
  return <StatusContext value={value}>{children}</StatusContext>;
}

/**
 * Same pill geometry as Workpex: a fixed 102x18 box with 6px corners (not a capsule) —
 * the measured 113x21 at the chosen density (ADR-0076) —
 * the label centred and truncated when it does not fit — the reference's "READY TO
 * DISP..". A fixed width is what keeps the Lead Status column the same width whatever
 * statuses a page happens to hold.
 */
const BADGE_CLASS =
  "inline-flex h-4.5 w-status-badge max-w-full items-center justify-center rounded-md px-2 text-xs font-medium";

export function LeadStatusBadge({ lead }: { lead: LeadListItem }) {
  const ctx = useContext(StatusContext);
  const { colorsFor } = useStages();
  const badgeCls = colorsFor(lead.status).badge;
  const locked = orderLockReason(lead.logisticsOrder);

  // No provider (e.g. reused outside the list), or a lead whose status its Logistics order
  // owns (the server refuses a change, 409): a plain, non-interactive pill.
  if (!ctx || locked) {
    return (
      <span className={cn(BADGE_CLASS, badgeCls)} title={locked ?? undefined}>
        <span className="truncate">{lead.status}</span>
      </span>
    );
  }

  return <InteractiveStatusBadge lead={lead} ctx={ctx} badgeCls={badgeCls} />;
}

function InteractiveStatusBadge({
  lead,
  ctx,
  badgeCls,
}: {
  lead: LeadListItem;
  ctx: StatusContextValue;
  badgeCls: string;
}) {
  const { stages: catalogue, pipeline: cataloguePipeline } = useStages();
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const pending = ctx.pendingId === lead.id;

  // The options are the stages of the lead's OWN pipeline — the server refuses any other
  // (400). The shared catalogue is the default pipeline's, so a lead on another board has its
  // own pipeline's stages fetched when the menu first opens.
  const foreign = lead.pipeline !== cataloguePipeline;
  const [own, setOwn] = useState<{ pipeline: string; stages: Stage[] } | null>(
    null,
  );
  useEffect(() => {
    if (!open || !foreign || own?.pipeline === lead.pipeline) return;
    const controller = new AbortController();
    fetchStages(lead.pipeline, controller.signal)
      .then((list) => setOwn({ pipeline: lead.pipeline, stages: list }))
      .catch(() => {});
    return () => controller.abort();
  }, [open, foreign, lead.pipeline, own]);
  const stages = !foreign
    ? catalogue
    : own?.pipeline === lead.pipeline
      ? own.stages
      : [];

  // Escape returns focus to the badge; the layer handles every other dismissal.
  const close = (reason: AnchoredLayerCloseReason) => {
    setOpen(false);
    if (reason === "escape") btnRef.current?.focus();
  };

  // When opened by keyboard (Enter/Space report a click detail of 0), pull focus
  // into the list on open; a mouse open (detail ≥ 1) leaves focus untouched, so
  // mouse behaviour is unchanged.
  const focusOnOpenRef = useRef(false);

  const toggle = (event?: ReactMouseEvent<HTMLButtonElement>) => {
    if (pending) return;
    focusOnOpenRef.current = !open && (event?.detail ?? 0) === 0;
    setOpen((value) => !value);
  };

  // On a keyboard open, move focus to the selected option (else the first) so the
  // Arrow keys work immediately — mirrors lead-tags-cell's autoFocus-in.
  useEffect(() => {
    if (!open || !focusOnOpenRef.current) return;
    focusOnOpenRef.current = false;
    const options =
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    if (!options?.length) return;
    const selected = [...options].findIndex(
      (option) => option.getAttribute("aria-selected") === "true",
    );
    options[selected >= 0 ? selected : 0]?.focus();
  }, [open]);

  const pick = (status: string) => {
    setOpen(false);
    btnRef.current?.focus();
    if (status !== lead.status) ctx.onChange(lead, status);
  };

  // Arrow keys roam the options; Enter/Space on a focused option selects it via the
  // button's own click; Escape is handled by the layer's onClose.
  const onListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const options =
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]');
    if (!options?.length) return;
    event.preventDefault();
    const list = [...options];
    const current = list.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === "ArrowDown"
        ? Math.min(current + 1, list.length - 1)
        : Math.max(current - 1, 0);
    list[next]?.focus();
  };

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        disabled={pending}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={cn(
          BADGE_CLASS,
          badgeCls,
          "focus-ring cursor-pointer gap-1 transition-opacity",
          pending && "opacity-60",
        )}
      >
        <span className="truncate">{lead.status}</span>
        {pending && (
          <IconLoader2 size={12} className="animate-spin" aria-hidden="true" />
        )}
      </button>

      <AnchoredLayer
        open={open}
        onClose={close}
        anchorRef={btnRef}
        ref={panelRef}
        minWidth={208}
        role="listbox"
        aria-label="Set lead status"
        onKeyDown={onListKeyDown}
        className="max-h-72 overflow-y-auto py-1"
      >
        {stages.map((option) => {
          const selected = option.name === lead.status;
          return (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={selected}
              tabIndex={-1}
              onClick={() => pick(option.name)}
              className="focus-ring-inset flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-ink transition-colors duration-(--duration-shell) ease-shell hover:bg-canvas"
            >
              <span
                className={cn(
                  "size-3.5 shrink-0 rounded-sm",
                  stageColorClasses(option.color).swatch,
                )}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">{option.name}</span>
              {selected && (
                <IconCheck
                  size={16}
                  stroke={2}
                  className="shrink-0 text-brand-strong"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </AnchoredLayer>
    </>
  );
}
