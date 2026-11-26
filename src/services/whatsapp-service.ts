import { apiGet, apiPost } from "@/lib/api-client";

/**
 * WhatsApp through DoubleTick (DoubleTick integration S1/S2). The provider key and URLs stay
 * on the server; these calls only ever reach Emarath's own API.
 */

/** Who sends through DoubleTick (client answer 3.4). The server enforces the same rule. */
export const WHATSAPP_SEND_ROLE = "SALES_AGENT";

export interface WhatsappTemplate {
  name: string;
  language: string;
  category: string;
  headerFormat: string | null;
  body: string;
  /** False when the template needs values Emarath cannot fill yet. */
  sendable: boolean;
}

export interface WhatsappTemplatesResponse {
  /** False while DoubleTick is not set up on the server: keep the wa.me hand-off. */
  enabled: boolean;
  templates: WhatsappTemplate[];
}

/** One row of a lead's Whatsapp Log. */
export interface WhatsappMessage {
  id: string;
  providerMessageId: string;
  sentAt: string;
  templateName: string;
  content: string | null;
  sentBy: string | null;
  source: "DoubleTick";
  /** PENDING (unconfirmed), ENQUEUED, SENT, DELIVERED, READ or FAILED. */
  status: string;
  failureReason: string | null;
}

export function getWhatsappTemplates(
  signal?: AbortSignal,
): Promise<WhatsappTemplatesResponse> {
  return apiGet<WhatsappTemplatesResponse>(
    "/whatsapp/templates",
    undefined,
    signal,
  );
}

/**
 * Send one approved template to a lead. `messageId` is generated once per message and
 * repeated on a retry, so a retried request never sends a second WhatsApp message.
 */
export function sendLeadWhatsapp(
  leadId: string,
  input: {
    messageId: string;
    templateName: string;
    language: string;
    to: string;
  },
): Promise<WhatsappMessage> {
  return apiPost<WhatsappMessage>(`/leads/${leadId}/whatsapp`, input);
}

export function getLeadWhatsappMessages(
  leadId: string,
  signal?: AbortSignal,
): Promise<WhatsappMessage[]> {
  return apiGet<WhatsappMessage[]>(
    `/leads/${leadId}/whatsapp-messages`,
    undefined,
    signal,
  );
}
