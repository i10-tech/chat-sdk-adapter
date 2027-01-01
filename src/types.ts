/**
 * Decoded thread identifier for i10 email threads.
 * Encoded format: `i10:{toAddress}:{rootMessageIdHash}`
 */
export interface I10ThreadId {
  /** SHA-256 hash (first 16 hex chars) of the root Message-ID */
  rootMessageIdHash: string;
  /** First recipient email address, acts as "channel" identifier */
  toAddress: string;
}

/**
 * Decoded thread identifier for a thread of an i10 inbox.
 * Encoded format: `i10:{inboxId}:{threadId}`
 */
export interface I10InboxThreadId {
  /** The ID of the inbox. Acts as the "channel" identifier. */
  inboxId: string;
  /** The ID of the inbox thread. */
  threadId: string;
}

export interface I10RawMessage {
  /** File attachments */
  attachments?: I10Attachment[];
  /** CC recipients */
  cc?: string[];
  /** ISO 8601 timestamp */
  createdAt: string;
  /** Sender email address */
  from: string;
  /** Email headers (In-Reply-To, References, etc.) */
  headers?: Record<string, string>;
  /** HTML body */
  html?: string;
  /** i10 email ID (e.g., "4ef9a417-02e9-4d39-ad75-9611e0fcc33c") */
  id: string;
  /** The inbox ID, for an email of an inbox thread */
  inboxId?: string;
  /** The inbox thread ID, for an email of an inbox thread */
  inboxThreadId?: string;
  /** RFC 822 Message-ID header (e.g., "<abc@mail.example.com>"). Empty for an inbox reply, because the reply API returns only the email ID. */
  messageId: string;
  /** Reply-To addresses, for an email of an inbox thread. An inbox reply goes to these addresses, or to the sender when there are none. */
  replyTo?: string[];
  /** Email subject line */
  subject: string;
  /** Plain text body */
  text?: string;
  /** Recipient email addresses. Empty for an inbox reply, because the inbox API sets the recipients. */
  to: string[];
}

export interface I10Attachment {
  /** Base64-encoded content (outbound emails) */
  content?: string;
  /** MIME type. `application/octet-stream` for an inbox email, because the inbox API does not return it. */
  contentType: string;
  filename: string;
  /** Attachment ID (inbox emails) */
  id?: string;
  /** Size in bytes (inbox emails) */
  size?: number;
  /** Download URL (inbound emails) */
  url?: string;
}

/**
 * i10 API key, or a function that returns one. The adapter calls the
 * function each time it calls the i10 API, so a rotated key takes effect
 * without a new adapter.
 */
export type I10ApiKey = string | (() => string | Promise<string>);

/**
 * Custom webhook verifier. Receives the incoming `Request` and the raw body
 * text that the adapter already read. Return a truthy value to accept the
 * request. Return a falsy value or throw to reject it with `401`.
 */
export type I10WebhookVerifier = (
  request: Request,
  body: string
) => unknown | Promise<unknown>;

interface I10AdapterBaseConfig {
  /** i10 API key, or a function that returns one. Falls back to I10_API_KEY env var. */
  apiKey?: I10ApiKey;
  /** Sender email address (required). */
  fromAddress: string;
  /** Display name for the From header (optional). */
  fromName?: string;
  /**
   * Start a new inbox thread from `openDM()`, with a standalone draft. Requires
   * `inboxId` or `inboxEmailAddress`. Subscribe your webhook to `inbox.draft.sent`
   * and use a persistent state adapter. Defaults to `false`, and `openDM()` sends
   * with `i10.emails.send()`.
   */
  startInboxThreads?: boolean;
  /** i10 webhook signing secret. Falls back to I10_WEBHOOK_SECRET env var. */
  webhookSecret?: string;
  /**
   * Custom webhook verifier, used in place of the Svix signature check. When
   * set, `webhookSecret` and I10_WEBHOOK_SECRET are ignored. Use it when a
   * trusted proxy verifies the i10 signature and forwards the webhook with
   * its own credential.
   */
  webhookVerifier?: I10WebhookVerifier;
}

/** Selects the i10 inbox. Set `inboxId` or `inboxEmailAddress`, not both. */
export type I10InboxConfig =
  | {
      /**
       * i10 inbox ID. When set, the adapter handles `inbox.email.received` events
       * for this inbox only, ignores `email.received`, and replies in the inbox thread.
       */
      inboxId?: string;
      inboxEmailAddress?: never;
    }
  | {
      inboxId?: never;
      /**
       * i10 inbox email address, such as `support@example.com`. It works as `inboxId` does.
       * On the first `inbox.email.received` event, the adapter gets the inbox ID with
       * `i10.inboxes.get()` and keeps it.
       */
      inboxEmailAddress?: string;
    };

export type I10AdapterConfig = I10AdapterBaseConfig & I10InboxConfig;

export interface I10WebhookPayload {
  created_at: string;
  data: {
    email_id: string;
    from: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    message_id: string;
    attachments?: Array<{
      content_disposition?: string;
      content_id?: string;
      content_type: string;
      filename: string;
      id?: string;
    }>;
  };
  type: "email.received";
}

export interface I10InboxWebhookPayload {
  created_at: string;
  data: {
    source: "api" | "dashboard" | "agent" | "system";
    inbox_id: string;
    thread_id: string;
    email_id: string;
    /** The email without `html` or `text`. Absent when the email no longer exists. */
    email?: Omit<I10InboxEmail, "html" | "text">;
    /** Absent when the thread no longer exists. */
    thread?: {
      object: "inbox_thread";
      id: string;
      subject: string | null;
      folder: "inbox" | "archive" | "spam" | "sent" | "trash";
      labels: Array<{ id: string; name: string; color: string }>;
      read: boolean;
    };
  };
  type: "inbox.email.received";
}

export interface I10InboxDraftSentPayload {
  created_at: string;
  data: {
    source: "api" | "dashboard" | "agent" | "system";
    inbox_id: string;
    thread_id: string;
    email_id: string;
    draft_id: string;
  };
  type: "inbox.draft.sent";
}

export interface I10InboxEmail {
  attachments: Array<{
    filename: string | null;
    id: string;
    size: number | null;
  }>;
  bcc: string[];
  cc: string[];
  direction: "inbound" | "outbound";
  from: string;
  html: string | null;
  id: string;
  message_id: string | null;
  read: boolean;
  received_at: string;
  reply_to: string[];
  subject: string | null;
  text: string | null;
  to: string[];
}

export interface I10ReceivedEmail {
  attachments?: Array<{
    content_disposition?: string;
    content_id?: string;
    content_type: string;
    filename: string;
    id?: string;
  }>;
  cc?: string[];
  created_at: string;
  from: string;
  headers?: Record<string, string>;
  html?: string;
  id: string;
  message_id: string;
  subject: string;
  text?: string;
  to: string[];
}
