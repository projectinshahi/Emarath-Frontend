"use client";

import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { MultiSelect } from "@/components/ui/MultiSelect";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/components/auth/auth-context";
import { whatsappUrl } from "@/lib/whatsapp";
import { ApiError, apiReason, isAbortError } from "@/lib/api-client";
import {
  WHATSAPP_TEMPLATES,
  renderTemplate,
} from "@/components/leads/whatsapp-templates";
import {
  WHATSAPP_SEND_ROLE,
  getWhatsappTemplates,
  sendLeadWhatsapp,
  type WhatsappTemplate,
} from "@/services/whatsapp-service";
import type { LeadListItem } from "@/services/leads-service";
import type { SelectOption } from "@/types";

type LeadWhatsappDrawerProps = {
  open: boolean;
  /** The lead the message is for — its phone prefills the field, its name the preview. */
  lead: LeadListItem;
  onClose: () => void;
  /** Hands the composed message + final number to the caller's existing WhatsApp path. */
  onSend: (payload: { phone: string; message: string }) => void;
  /** Called whenever a send wrote or changed a message, so a caller can refresh its Whatsapp Log. */
  onSent?: () => void;
};

/**
 * Which way this composer sends. `wa`: the original `wa.me` hand-off with the placeholder
 * templates — every role but the Sales Agent, and the agent too whenever DoubleTick is off or
 * its templates cannot be read. `doubletick`: the approved templates of the Emarath number,
 * sent by the server (DoubleTick S2; client answer 3.4).
 */
type Mode =
  | { kind: "loading" }
  | { kind: "wa" }
  | { kind: "doubletick"; templates: WhatsappTemplate[] };

const templateKey = (t: { name: string; language: string }) =>
  `${t.name}|${t.language}`;

/**
 * The Workpex "Send Whatsapp Message" composer (LEAD-10.2, from the verified
 * Workpex screenshots). Inserted BEFORE the existing `wa.me` deep-link: clicking
 * the row's WhatsApp icon opens this drawer instead of navigating, and only the
 * Send button hands off to WhatsApp (the caller keeps the deep-link behaviour).
 *
 * The lead's phone prefills the shared `PhoneInput` (country-code selector + number);
 * a template is chosen from `MultiSelect` (constrained to one — the removable chip
 * Workpex shows). For a Sales Agent with DoubleTick set up, the list is the Emarath
 * number's approved templates and Send goes through the server; otherwise the
 * placeholder templates and the `wa.me` hand-off stay exactly as they were.
 */
export function LeadWhatsappDrawer({
  open,
  lead,
  onClose,
  onSend,
  onSent,
}: LeadWhatsappDrawerProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const canUseDoubleTick = user?.role === WHATSAPP_SEND_ROLE;

  const [phone, setPhone] = useState(lead.primaryPhone);
  // One template at a time: MultiSelect gives the checkbox+chip look Workpex uses,
  // and slicing to the last pick keeps it single-select with a removable chip.
  const [templateIds, setTemplateIds] = useState<string[]>([]);
  const [mode, setMode] = useState<Mode>(
    canUseDoubleTick ? { kind: "loading" } : { kind: "wa" },
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One id per message, kept across every retry so the server never sends it twice (see below).
  const [messageId, setMessageId] = useState(() => crypto.randomUUID());

  useEffect(() => {
    if (!canUseDoubleTick) return;
    const controller = new AbortController();
    getWhatsappTemplates(controller.signal)
      .then((res) =>
        setMode(
          res.enabled
            ? { kind: "doubletick", templates: res.templates }
            : { kind: "wa" },
        ),
      )
      .catch((err: unknown) => {
        // DoubleTick unreachable or refusing: the wa.me hand-off still works.
        if (!isAbortError(err)) setMode({ kind: "wa" });
      });
    return () => controller.abort();
  }, [canUseDoubleTick]);

  const options = useMemo<SelectOption[]>(() => {
    if (mode.kind === "doubletick") {
      return mode.templates.map((t) => ({
        label: t.sendable
          ? t.name
          : `${t.name} (needs values — not available yet)`,
        value: templateKey(t),
        disabled: !t.sendable,
      }));
    }
    return WHATSAPP_TEMPLATES.map((t) => ({ label: t.name, value: t.id }));
  }, [mode]);

  const dtTemplate =
    mode.kind === "doubletick"
      ? mode.templates.find((t) => templateKey(t) === templateIds[0])
      : undefined;
  const waTemplate =
    mode.kind === "wa"
      ? WHATSAPP_TEMPLATES.find((t) => t.id === templateIds[0])
      : undefined;
  const message = dtTemplate
    ? dtTemplate.body
    : waTemplate
      ? renderTemplate(waTemplate.body, { name: lead.name })
      : "";

  // Send is inert until a template is chosen and the number is dialable — matching
  // Workpex's disabled Send before a template is selected.
  const canSend =
    !sending &&
    Boolean(dtTemplate?.sendable ?? waTemplate) &&
    whatsappUrl(phone) !== null;

  /*
    The message id changes only once this message's outcome is definite — DoubleTick took it, or
    refused it (a FAILED row), or the id belongs to another lead (409). Every other answer keeps
    it: when nothing was claimed the same id simply sends, and when the send is unconfirmed the
    server checks it instead of sending again. So no retry, timeout or error can duplicate it.
  */
  const sendViaDoubleTick = async (template: WhatsappTemplate) => {
    setSending(true);
    setError(null);
    try {
      const sent = await sendLeadWhatsapp(lead.id, {
        messageId,
        templateName: template.name,
        language: template.language,
        to: phone,
      });
      onSent?.();
      if (sent.providerMessageId !== messageId) {
        // The server answered with this lead's earlier, unconfirmed message: nothing new was sent.
        setError(
          sent.status === "PENDING"
            ? "An earlier WhatsApp message to this lead is not confirmed yet, so nothing new was sent. Press Send again in a moment to check it."
            : `An earlier WhatsApp message to this lead (${sent.templateName}) has now gone out, so nothing new was sent. Press Send again to send this one.`,
        );
        return;
      }
      if (sent.status === "PENDING") {
        setError(
          "DoubleTick has not confirmed this message yet. Press Send again to check it — it will not be sent twice.",
        );
        return;
      }
      setMessageId(crypto.randomUUID());
      if (sent.status === "FAILED") {
        setError(
          sent.failureReason ?? "WhatsApp could not deliver the message.",
        );
        return;
      }
      toast({
        title:
          sent.status === "ENQUEUED"
            ? `WhatsApp message queued for ${lead.name}`
            : `WhatsApp message sent to ${lead.name}`,
        tone: "success",
      });
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setMessageId(crypto.randomUUID());
      }
      const reason =
        (err instanceof ApiError && (apiReason(err) ?? err.message)) ||
        "Emarath could not be reached.";
      setError(
        err instanceof ApiError && err.status < 500
          ? reason
          : `${reason} Press Send again to check — the message will not be sent twice.`,
      );
    } finally {
      setSending(false);
    }
  };

  const handleSend = () => {
    if (!canSend) return;
    if (dtTemplate) void sendViaDoubleTick(dtTemplate);
    else onSend({ phone, message });
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Send Whatsapp Message"
      width="max-w-xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={!canSend}>
            {sending ? "Sending…" : "Send"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-medium text-ink">Send To</h3>
          <p className="text-sm text-ink-muted">
            Enter the recipient&apos;s WhatsApp number to send a message. Make
            sure to include the country code for successful delivery.
          </p>
          <PhoneInput value={phone} onChange={setPhone} />
        </section>

        <section className="flex flex-col gap-3 rounded-surface border border-hairline p-4">
          {mode.kind === "loading" ? (
            <p
              className="py-10 text-center text-sm text-ink-subtle"
              role="status"
            >
              Loading templates…
            </p>
          ) : (
            <>
              <MultiSelect
                options={options}
                value={templateIds}
                onChange={(next) => {
                  setTemplateIds(next.slice(-1));
                  setError(null);
                }}
                placeholder="Choose Template"
              />

              {message ? (
                <p className="whitespace-pre-wrap text-sm text-ink">
                  {message}
                </p>
              ) : (
                <p className="py-10 text-center text-sm text-ink-subtle">
                  No template selected.
                  <br />
                  Choose template from the list
                </p>
              )}
            </>
          )}
        </section>

        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </div>
    </Drawer>
  );
}
