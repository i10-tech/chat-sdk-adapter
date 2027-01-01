// @i10/chat-sdk-adapter

export type { ChatInstance } from "./adapter.js";
export { I10Adapter } from "./adapter.js";
export type {
  I10AdapterConfig,
  I10ApiKey,
  I10Attachment,
  I10InboxConfig,
  I10InboxDraftSentPayload,
  I10InboxEmail,
  I10InboxThreadId,
  I10InboxWebhookPayload,
  I10RawMessage,
  I10ReceivedEmail,
  I10ThreadId,
  I10WebhookPayload,
  I10WebhookVerifier,
} from "./types.js";

import { I10Adapter } from "./adapter.js";
import type { I10AdapterConfig } from "./types.js";

/**
 * Create a new i10 adapter instance.
 * Reads config + env vars (I10_API_KEY, I10_WEBHOOK_SECRET).
 * `webhookVerifier` replaces the webhook secret when set.
 */
export function createI10Adapter(config: I10AdapterConfig): I10Adapter {
  const adapter = new I10Adapter(config);

  return adapter;
}
