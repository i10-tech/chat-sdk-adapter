import type { I10ReceivedEmail, I10WebhookPayload } from "../../src/types.js";

export const validWebhookPayload: I10WebhookPayload = {
  type: "email.received",
  created_at: "2025-01-15T10:30:00Z",
  data: {
    email_id: "re_webhook_123",
    from: "sender@example.com",
    to: ["bot@example.com"],
    subject: "Test webhook email",
    message_id: "<webhook-msg-1@mail.example.com>",
  },
};

export const replyWebhookPayload: I10WebhookPayload = {
  type: "email.received",
  created_at: "2025-01-15T10:35:00Z",
  data: {
    email_id: "re_webhook_456",
    from: "sender@example.com",
    to: ["bot@example.com"],
    subject: "Re: Test webhook email",
    message_id: "<webhook-msg-2@mail.example.com>",
  },
};

export const receivedEmail: I10ReceivedEmail = {
  id: "re_webhook_123",
  from: "sender@example.com",
  to: ["bot@example.com"],
  subject: "Test webhook email",
  message_id: "<webhook-msg-1@mail.example.com>",
  text: "Hello from the webhook test!",
  html: "<p>Hello from the webhook test!</p>",
  headers: {},
  created_at: "2025-01-15T10:30:00Z",
};

export const receivedReplyEmail: I10ReceivedEmail = {
  id: "re_webhook_456",
  from: "sender@example.com",
  to: ["bot@example.com"],
  subject: "Re: Test webhook email",
  message_id: "<webhook-msg-2@mail.example.com>",
  text: "This is a reply!",
  html: "<p>This is a reply!</p>",
  headers: {
    "In-Reply-To": "<webhook-msg-1@mail.example.com>",
    References: "<webhook-msg-1@mail.example.com>",
  },
  created_at: "2025-01-15T10:35:00Z",
};

export const emailWithAttachments: I10ReceivedEmail = {
  ...receivedEmail,
  id: "re_with_attach",
  attachments: [
    { filename: "document.pdf", content_type: "application/pdf" },
    { filename: "image.png", content_type: "image/png" },
  ],
};
