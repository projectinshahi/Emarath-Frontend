"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DatePicker } from "@/components/ui/DatePicker";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import { dateKey, keyBound } from "@/lib/date-time-range";
import {
  AWB_MAX_LENGTH,
  COURIER_MAX_LENGTH,
  DELIVERY_ATTEMPT_LIMIT,
  ORDER_ACTION_LABEL,
  QC_REMARKS_MAX_LENGTH,
  REASON_MAX_LENGTH,
  dispatchAwbError,
  formatDateOnly,
  orderNumberLabel,
  refetchAfterFailure,
  requiredReasonError,
  type OrderAction,
  type OrderActionInput,
} from "@/lib/logistics-orders";
import {
  fetchLogisticsOrder,
  runOrderAction,
  type LogisticsOrder,
} from "@/services/logistics-service";
import { LogisticsOrderEditModal } from "./logistics-order-edit";

const PRIMARY: ReadonlySet<OrderAction> = new Set([
  "QC_VERIFY",
  "RESUBMIT",
  "DELIVER",
  "DISPATCH",
]);

/** The actions that turn an order back or end it: kept apart from the ones that move it on. */
const ENDING: ReadonlySet<OrderAction> = new Set([
  "QC_REJECT",
  "CANCEL",
  "RTO",
]);

const DONE: Record<OrderAction, string> = {
  QC_VERIFY: "verified by QC",
  QC_REJECT: "rejected by QC",
  RESUBMIT: "resubmitted to QC",
  EDIT: "updated",
  SET_DELIVERY_DATE: "delivery date updated",
  CORRECT_DELIVERY_DATE: "delivery date corrected",
  ADD_AWB: "AWB added",
  CORRECT_AWB: "AWB corrected",
  RECORD_ATTEMPT: "failed delivery attempt recorded",
  DISPATCH: "dispatched",
  DELIVER: "marked as delivered",
  CANCEL: "cancelled",
  RTO: "marked as RTO",
};

/** The API's refusal of an AWB another order already holds — a field error, not a reload. */
const AWB_TAKEN = /AWB.*already used/i;

/**
 * The order panel's actions (ADR-0085, client clarification of 2026-10-01). It renders exactly
 * the `actions` the backend offered this caller for this order — never working anything out
 * from role or status — and each one sends its backend DTO as it stands: QC's optional approval
 * remarks and mandatory rejection reason, an optional note on a resubmit, dispatch with an
 * optional courier, the AWB entered after dispatch (client, 2026-11-20), a mandatory reason for
 * cancel and RTO, the Logistics Manager's two corrections, and Sales' delivery date before QC
 * verifies the order (Phase 2D).
 *
 * The backend stays the authority. A success hands back the order as it now stands, which
 * replaces the panel's copy (new status, new `allowedActions`). A 403, 404 or 409 means the order
 * or the caller's rights moved on since the panel loaded: the API's own message is shown and the
 * order is read again, so the panel shows the truth — never retried, never patched locally. The
 * exceptions stay in their form for another try: an AWB another order holds, and a delivery date
 * the API refused (a day before the business day's today).
 *
 * `onDialogChange` tells the drawer when one of these dialogs is open. They render above it, in
 * a portal, so a press inside one is "outside" the drawer — and must not close it.
 */
export function LogisticsOrderActions({
  order,
  actions,
  onOrderChange,
  onDialogChange,
}: {
  order: LogisticsOrder;
  actions: readonly OrderAction[];
  onOrderChange: (order: LogisticsOrder) => void;
  onDialogChange: (open: boolean) => void;
}) {
  const { toast } = useToast();
  const [open, setOpen] = useState<OrderAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [awbNumber, setAwbNumber] = useState("");
  const [courier, setCourier] = useState("");
  const [text, setText] = useState("");
  // A failed attempt's optional note, beside its required reason (`text`).
  const [remarks, setRemarks] = useState("");
  // The delivery day being chosen, `YYYY-MM-DD`, or "" for none.
  const [deliveryDate, setDeliveryDate] = useState("");
  const [fieldError, setFieldError] = useState<string | undefined>();

  // Reset on unmount too: a successful action can leave no actions, and the panel goes with
  // them while its dialog was still the open one.
  useEffect(() => {
    onDialogChange(open !== null);
    return () => onDialogChange(false);
  }, [open, onDialogChange]);

  const label = orderNumberLabel(order.orderNumber);
  const nextAttempt = order.deliveryAttempts.length + 1;

  const begin = (action: OrderAction) => {
    setAwbNumber("");
    // The AWB entry offers the courier recorded at dispatch, to keep or change.
    setCourier(action === "ADD_AWB" ? (order.courier ?? "") : "");
    setText("");
    setRemarks("");
    setDeliveryDate(order.deliveryDate ?? "");
    setFieldError(undefined);
    setOpen(action);
  };
  const dismiss = () => {
    if (!busy) setOpen(null);
  };

  const reload = async () => {
    try {
      onOrderChange(await fetchLogisticsOrder(order.id));
    } catch {
      toast({ title: "Couldn’t refresh the order", tone: "danger" });
    }
  };

  const submit = async (input: OrderActionInput) => {
    setBusy(true);
    try {
      const updated = await runOrderAction(order.id, input);
      setOpen(null);
      toast({ title: `Order ${label} ${DONE[input.action]}`, tone: "success" });
      onOrderChange(updated);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : undefined;
      const message =
        (error instanceof ApiError && error.messages.join(" · ")) ||
        "Couldn’t update the order — try again.";
      if (
        (input.action === "ADD_AWB" || input.action === "CORRECT_AWB") &&
        status === 409 &&
        AWB_TAKEN.test(message)
      ) {
        setFieldError(message);
        return;
      }
      if (
        (input.action === "SET_DELIVERY_DATE" ||
          input.action === "CORRECT_DELIVERY_DATE") &&
        status === 400
      ) {
        setFieldError(message);
        return;
      }
      toast({ title: message, tone: "danger" });
      if (refetchAfterFailure(status)) {
        setOpen(null);
        await reload();
      }
    } finally {
      setBusy(false);
    }
  };

  /** Submits when `error` finds nothing; otherwise shows it on the field. */
  const checked = (error: string | undefined, input: OrderActionInput) => {
    setFieldError(error);
    if (!error) void submit(input);
  };

  const textField = (
    fieldLabel: string,
    options: { required?: boolean; maxLength: number },
  ) => (
    <FormField
      label={fieldLabel}
      required={options.required}
      hint={options.required ? undefined : "Optional"}
      error={options.required ? fieldError : undefined}
    >
      {(control) => (
        <Textarea
          {...control}
          value={text}
          maxLength={options.maxLength}
          rows={3}
          autoFocus
          onChange={(event) => {
            setText(event.target.value);
            if (fieldError) setFieldError(undefined);
          }}
        />
      )}
    </FormField>
  );

  const awbField = (fieldLabel: string) => (
    <FormField label={fieldLabel} required error={fieldError}>
      {(control) => (
        <Input
          {...control}
          value={awbNumber}
          maxLength={AWB_MAX_LENGTH}
          autoFocus
          onChange={(event) => {
            setAwbNumber(event.target.value);
            if (fieldError) setFieldError(undefined);
          }}
        />
      )}
    </FormField>
  );

  // `focus` gives it the dialog's first focus where it is the only field (dispatch).
  const courierField = (focus: boolean) => (
    <FormField label="Courier" hint="Optional">
      {(control) => (
        <Input
          {...control}
          value={courier}
          maxLength={COURIER_MAX_LENGTH}
          autoFocus={focus}
          onChange={(event) => setCourier(event.target.value)}
        />
      )}
    </FormField>
  );

  const footer = (
    confirmLabel: string,
    onConfirm: () => void,
    danger = false,
    disabled = false,
  ) => (
    <>
      <Button variant="ghost" onClick={dismiss} disabled={busy}>
        Cancel
      </Button>
      <Button
        variant={danger ? "danger" : "primary"}
        isLoading={busy}
        disabled={disabled}
        onClick={onConfirm}
      >
        {confirmLabel}
      </Button>
    </>
  );

  const button = (action: OrderAction) => (
    <Button
      key={action}
      variant={PRIMARY.has(action) ? "primary" : "secondary"}
      disabled={busy}
      onClick={() => begin(action)}
    >
      {ORDER_ACTION_LABEL[action]}
    </Button>
  );

  return (
    // Its own wrapping row across the footer: the drawer's footer does not wrap, and four controls
    // do not fit side by side on a phone. `actions` is `renderableActions`' list, already in the
    // footer's order; the ending ones lead it at the start, the rest close it at the end.
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
      {actions.filter((action) => ENDING.has(action)).map(button)}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-3">
        {actions.filter((action) => !ENDING.has(action)).map(button)}
      </div>

      <Modal
        open={open === "QC_VERIFY"}
        onClose={dismiss}
        title={`QC verify order ${label}`}
        size="sm"
        footer={footer(
          "Verify",
          () => void submit({ action: "QC_VERIFY", remarks: text }),
        )}
      >
        {textField("Remarks", { maxLength: QC_REMARKS_MAX_LENGTH })}
      </Modal>

      <Modal
        open={open === "QC_REJECT"}
        onClose={dismiss}
        title={`Reject order ${label}`}
        size="sm"
        footer={footer(
          "Reject order",
          () =>
            checked(requiredReasonError(text), {
              action: "QC_REJECT",
              remarks: text,
            }),
          true,
        )}
      >
        <div className="flex flex-col gap-4">
          {/* Describes the backend as built; "A Sales Manager" follows
              RESUBMIT_ROLES and changes with open client question Q18. */}
          <p className="text-ink-muted">
            The lead moves to QC NOT APPROVED so Sales can correct it. A Sales
            Manager then resubmits this same order.
          </p>
          {textField("Rejection reason", {
            required: true,
            maxLength: QC_REMARKS_MAX_LENGTH,
          })}
        </div>
      </Modal>

      <Modal
        open={open === "RESUBMIT"}
        onClose={dismiss}
        title={`Resubmit order ${label} to QC`}
        size="sm"
        footer={footer(
          "Resubmit",
          () => void submit({ action: "RESUBMIT", remarks: text }),
        )}
      >
        <div className="flex flex-col gap-4">
          {/* Describes `resubmit` as built: the client's answers of 2026-11-20
              settle Q10 for the resubmit — the lead's corrections are copied. */}
          <p className="text-ink-muted">
            The same order goes back to QC and the lead returns to Won. The
            corrections made on the lead — customer, address, products, amount
            and payment method — are copied onto the order for QC to review
            again. The lead must have its Product, QTY and Actual Amount filled
            in.
          </p>
          {textField("Note", { maxLength: QC_REMARKS_MAX_LENGTH })}
        </div>
      </Modal>

      <Modal
        open={open === "DISPATCH"}
        onClose={dismiss}
        title={`Dispatch order ${label}`}
        size="sm"
        footer={footer(
          "Dispatch",
          () => void submit({ action: "DISPATCH", courier }),
        )}
      >
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            The AWB / tracking number is added after dispatch, once the courier
            has generated it.
          </p>
          {courierField(true)}
        </div>
      </Modal>

      <Modal
        open={open === "ADD_AWB"}
        onClose={dismiss}
        title={`Add the AWB of order ${label}`}
        size="sm"
        footer={footer("Save AWB", () =>
          checked(dispatchAwbError(awbNumber), {
            action: "ADD_AWB",
            awbNumber,
            courier,
          }),
        )}
      >
        <div className="flex flex-col gap-4">
          {awbField("AWB / Tracking Number")}
          {courierField(false)}
        </div>
      </Modal>

      <ConfirmDialog
        open={open === "DELIVER"}
        onCancel={dismiss}
        onConfirm={() => void submit({ action: "DELIVER" })}
        title={`Mark order ${label} as delivered?`}
        description="The order will move to Delivered."
        confirmLabel="Mark as delivered"
        busy={busy}
      />

      <Modal
        open={open === "CANCEL"}
        onClose={dismiss}
        title={`Cancel order ${label}?`}
        size="sm"
        footer={footer(
          "Cancel order",
          () =>
            checked(requiredReasonError(text), {
              action: "CANCEL",
              reason: text,
            }),
          true,
        )}
      >
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            A cancelled order cannot move to any other status.
          </p>
          {textField("Cancellation reason", {
            required: true,
            maxLength: REASON_MAX_LENGTH,
          })}
        </div>
      </Modal>

      <Modal
        open={open === "RTO"}
        onClose={dismiss}
        title={`Mark order ${label} as RTO?`}
        size="sm"
        footer={footer("Mark as RTO", () =>
          checked(requiredReasonError(text), { action: "RTO", reason: text }),
        )}
      >
        {textField("RTO reason", {
          required: true,
          maxLength: REASON_MAX_LENGTH,
        })}
      </Modal>

      <Modal
        open={open === "RECORD_ATTEMPT"}
        onClose={dismiss}
        title={`Record a failed delivery attempt on order ${label}`}
        size="sm"
        footer={footer("Record attempt", () =>
          checked(requiredReasonError(text), {
            action: "RECORD_ATTEMPT",
            reason: text,
            remarks,
          }),
        )}
      >
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            This will be attempt {nextAttempt} of {DELIVERY_ATTEMPT_LIMIT}. The
            order stays Dispatched; a shipment is cancelled after{" "}
            {DELIVERY_ATTEMPT_LIMIT} failed attempts.
          </p>
          {textField("Why the delivery failed", {
            required: true,
            maxLength: REASON_MAX_LENGTH,
          })}
          <FormField label="Note" hint="Optional">
            {(control) => (
              <Textarea
                {...control}
                value={remarks}
                maxLength={QC_REMARKS_MAX_LENGTH}
                rows={2}
                onChange={(event) => setRemarks(event.target.value)}
              />
            )}
          </FormField>
        </div>
      </Modal>

      <Modal
        open={open === "CORRECT_AWB"}
        onClose={dismiss}
        title={`Correct the AWB of order ${label}`}
        size="sm"
        footer={footer("Save AWB", () =>
          checked(dispatchAwbError(awbNumber), {
            action: "CORRECT_AWB",
            awbNumber,
          }),
        )}
      >
        <div className="flex flex-col gap-4">
          <p className="text-ink-muted">
            Current AWB:{" "}
            <span className="font-medium text-ink">
              {order.awbNumber ?? "—"}
            </span>
            . The old number stays in the order’s Journey.
          </p>
          {awbField("New AWB / Tracking Number")}
        </div>
      </Modal>

      <Modal
        open={open === "SET_DELIVERY_DATE"}
        onClose={dismiss}
        title={`Delivery date of order ${label}`}
        size="sm"
        footer={footer(
          "Save date",
          () =>
            void submit({
              action: "SET_DELIVERY_DATE",
              deliveryDate,
            }),
          false,
          !deliveryDate || deliveryDate === order.deliveryDate,
        )}
      >
        <div className="flex flex-col gap-4">
          {/* Describes `setDeliveryDate` as built: provisional defaults P2 and P4 (ADR-0094), and
              the client's answer to D3 (2026-10-17) — every order must have a date, so it can be
              changed but never cleared, and QC does not verify an order without one. */}
          <p className="text-ink-muted">
            The day the customer asked for. QC can’t verify the order without
            it. It can change until QC verifies the order; after that, the
            Logistics team corrects it, with a reason.
          </p>
          <FormField
            label="Delivery Date"
            hint="Today or a later day."
            error={fieldError}
          >
            {(control) => (
              // A calendar day: the picker's local date is kept as its YYYY-MM-DD parts, never
              // converted to an instant, so no timezone can move it.
              <div className="flex items-center gap-2">
                <DatePicker
                  numeric
                  className="min-w-0 flex-1"
                  value={keyBound(deliveryDate).day}
                  onChange={(day) => {
                    setDeliveryDate(day ? dateKey(day) : "");
                    if (fieldError) setFieldError(undefined);
                  }}
                  placeholder="DD/MM/YYYY"
                  aria-label={
                    deliveryDate
                      ? `Delivery Date, ${formatDateOnly(deliveryDate)}`
                      : "Delivery Date, not set"
                  }
                  aria-describedby={control["aria-describedby"]}
                />
              </div>
            )}
          </FormField>
        </div>
      </Modal>

      <Modal
        open={open === "CORRECT_DELIVERY_DATE"}
        onClose={dismiss}
        title={`Correct the delivery date of order ${label}`}
        size="sm"
        footer={footer(
          "Save correction",
          () =>
            void submit({
              action: "CORRECT_DELIVERY_DATE",
              deliveryDate,
              reason: text,
            }),
          false,
          !deliveryDate || deliveryDate === order.deliveryDate || !text.trim(),
        )}
      >
        <div className="flex flex-col gap-4">
          {/* The client's answer of 2026-10-17: the Logistics team corrects the date once QC has
              verified the order, before or after dispatch; it can't be cleared, and the reason
              is kept on the order's Journey. */}
          <p className="text-ink-muted">
            Re-dates this order when the customer’s day changes. The date can’t
            be cleared, and the reason is kept in the order’s Journey.
          </p>
          <FormField
            label="Delivery Date"
            required
            hint="Today or a later day."
            error={fieldError}
          >
            {(control) => (
              // A calendar day: the picker's local date is kept as its YYYY-MM-DD parts, never
              // converted to an instant, so no timezone can move it.
              <DatePicker
                numeric
                value={keyBound(deliveryDate).day}
                onChange={(day) => {
                  setDeliveryDate(day ? dateKey(day) : "");
                  if (fieldError) setFieldError(undefined);
                }}
                placeholder="DD/MM/YYYY"
                aria-label={
                  deliveryDate
                    ? `Delivery Date, ${formatDateOnly(deliveryDate)}`
                    : "Delivery Date, not set"
                }
                aria-describedby={control["aria-describedby"]}
              />
            )}
          </FormField>
          <FormField label="Reason for the correction" required>
            {(control) => (
              <Textarea
                {...control}
                value={text}
                maxLength={REASON_MAX_LENGTH}
                rows={3}
                onChange={(event) => setText(event.target.value)}
              />
            )}
          </FormField>
        </div>
      </Modal>

      {open === "EDIT" && (
        <LogisticsOrderEditModal
          order={order}
          busy={busy}
          onClose={dismiss}
          onSave={(changes) => void submit({ action: "EDIT", changes })}
        />
      )}
    </div>
  );
}
