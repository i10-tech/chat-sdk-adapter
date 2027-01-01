import type { StateAdapter } from "chat";
import type { I10InboxThreadId, I10ThreadId } from "./types.js";
import { hashMessageId } from "./utils.js";

const WHITESPACE_RE = /\s+/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_TRACKED_MESSAGES = 100;

/** A thread that openDM() opened in an inbox. */
export interface NewInboxThread {
  /** The draft of the first email, once it is sent. */
  draftId?: string;
  /** The i10 thread, once the inbox.draft.sent event arrives. */
  i10ThreadId?: string;
  toAddress: string;
}

interface ResolveInput {
  inReplyTo: string | undefined;
  messageId: string;
  references: string | undefined;
  toAddress: string;
}

export class ThreadResolver {
  state: StateAdapter | null = null;

  private readonly messageToThread = new Map<string, string>();
  private readonly threadMessages = new Map<string, string[]>();
  private readonly threadSubjects = new Map<string, string>();
  private readonly inboxThreadEmails = new Map<string, string>();
  private readonly values = new Map<string, string>();

  encodeThreadId(id: I10ThreadId | I10InboxThreadId): string {
    if ("inboxId" in id) {
      return `i10:${id.inboxId}:${id.threadId}`;
    }
    return `i10:${id.toAddress}:${id.rootMessageIdHash}`;
  }

  decodeThreadId(threadId: string): I10ThreadId | I10InboxThreadId {
    const parts = threadId.split(":");
    if (parts.length !== 3 || parts[0] !== "i10" || !parts[1] || !parts[2]) {
      throw new Error(`Invalid thread ID format: ${threadId}`);
    }
    if (UUID_RE.test(parts[1]) && UUID_RE.test(parts[2])) {
      return { inboxId: parts[1], threadId: parts[2] };
    }
    return {
      toAddress: parts[1],
      rootMessageIdHash: parts[2],
    };
  }

  async resolveThreadId(input: ResolveInput): Promise<string> {
    const { toAddress, messageId, inReplyTo, references } = input;

    if (inReplyTo || references) {
      const candidateIds = this.extractMessageIds(inReplyTo, references);
      for (const candidate of candidateIds) {
        const existingThread = this.state
          ? await this.state.get<string>(`i10:message-thread:${candidate}`)
          : this.messageToThread.get(candidate);
        if (existingThread) {
          await this.trackMessage(existingThread, messageId);
          return existingThread;
        }
      }
    }

    const hash = hashMessageId(messageId);
    const threadId = this.encodeThreadId({
      toAddress,
      rootMessageIdHash: hash,
    });
    await this.trackMessage(threadId, messageId);
    return threadId;
  }

  async trackMessage(threadId: string, messageId: string): Promise<void> {
    if (this.state) {
      const key = `i10:thread-messages:${threadId}`;
      const messages = await this.state.getList<string>(key);
      if (!messages.includes(messageId)) {
        await this.state.appendToList(key, messageId, {
          maxLength: MAX_TRACKED_MESSAGES,
          ttlMs: STATE_TTL_MS,
        });
      }
      await this.state.set(
        `i10:message-thread:${messageId}`,
        threadId,
        STATE_TTL_MS
      );
      return;
    }

    this.messageToThread.set(messageId, threadId);
    const messages = this.threadMessages.get(threadId) || [];
    if (!messages.includes(messageId)) {
      messages.push(messageId);
    }
    this.threadMessages.set(threadId, messages);
  }

  async getReplyHeaders(
    threadId: string
  ): Promise<Record<string, string> | undefined> {
    const messages = this.state
      ? await this.state.getList<string>(`i10:thread-messages:${threadId}`)
      : this.threadMessages.get(threadId) || [];
    const lastMessageId = messages.at(-1);
    if (!lastMessageId) {
      return undefined;
    }

    return {
      "In-Reply-To": lastMessageId,
      References: messages.join(" "),
    };
  }

  async trackInboxEmail(threadId: string, emailId: string): Promise<void> {
    if (this.state) {
      await this.state.set(
        `i10:inbox-thread-email:${threadId}`,
        emailId,
        STATE_TTL_MS
      );
      return;
    }
    this.inboxThreadEmails.set(threadId, emailId);
  }

  async getInboxEmail(threadId: string): Promise<string | undefined> {
    if (this.state) {
      const emailId = await this.state.get<string>(
        `i10:inbox-thread-email:${threadId}`
      );
      return emailId ?? undefined;
    }
    return this.inboxThreadEmails.get(threadId);
  }

  /**
   * Track a thread that openDM() opened in an inbox. i10 creates the thread
   * when it sends the first email, so the chat thread ID is a placeholder until
   * linkInboxDraft() links it to the i10 thread.
   */
  async trackNewInboxThread(
    threadId: string,
    toAddress: string
  ): Promise<void> {
    await this.setValue(`i10:new-inbox-thread-to:${threadId}`, toAddress);
  }

  async getNewInboxThread(
    threadId: string
  ): Promise<NewInboxThread | undefined> {
    const toAddress = await this.getValue(
      `i10:new-inbox-thread-to:${threadId}`
    );
    if (!toAddress) {
      return undefined;
    }
    const [draftId, i10ThreadId] = await Promise.all([
      this.getValue(`i10:new-inbox-thread-draft:${threadId}`),
      this.getValue(`i10:new-inbox-thread-id:${threadId}`),
    ]);
    return { toAddress, draftId, i10ThreadId };
  }

  /** Track the draft of the first email of a new inbox thread, before it is sent. */
  async trackInboxDraft(draftId: string, threadId: string): Promise<void> {
    await this.setValue(`i10:inbox-draft-thread:${draftId}`, threadId);
  }

  async markNewInboxThreadSent(
    threadId: string,
    draftId: string
  ): Promise<void> {
    await this.setValue(`i10:new-inbox-thread-draft:${threadId}`, draftId);
  }

  /**
   * Link the i10 thread of a sent draft to the chat thread of openDM().
   * Returns `false` when the draft is not the first email of a new inbox thread.
   */
  async linkInboxDraft(draftId: string, i10ThreadId: string): Promise<boolean> {
    const threadId = await this.getValue(`i10:inbox-draft-thread:${draftId}`);
    if (!threadId) {
      return false;
    }
    await Promise.all([
      this.setValue(`i10:new-inbox-thread-id:${threadId}`, i10ThreadId),
      this.setValue(`i10:inbox-chat-thread:${i10ThreadId}`, threadId),
    ]);
    return true;
  }

  /** Get the chat thread ID of an i10 thread that openDM() opened. */
  getChatThreadId(i10ThreadId: string): Promise<string | undefined> {
    return this.getValue(`i10:inbox-chat-thread:${i10ThreadId}`);
  }

  // Written again on each use, so the TTL counts from the last email and not from openDM().
  async refreshNewInboxThread(
    threadId: string,
    thread: NewInboxThread
  ): Promise<void> {
    const { draftId, i10ThreadId, toAddress } = thread;
    if (!(this.state && i10ThreadId)) {
      return;
    }
    await Promise.all([
      this.setValue(`i10:new-inbox-thread-to:${threadId}`, toAddress),
      this.setValue(`i10:new-inbox-thread-id:${threadId}`, i10ThreadId),
      this.setValue(`i10:inbox-chat-thread:${i10ThreadId}`, threadId),
      draftId &&
        this.setValue(`i10:new-inbox-thread-draft:${threadId}`, draftId),
    ]);
  }

  async trackSubject(threadId: string, subject: string): Promise<void> {
    if (this.state) {
      await this.state.setIfNotExists(
        `i10:thread-subject:${threadId}`,
        subject,
        STATE_TTL_MS
      );
      return;
    }

    if (!this.threadSubjects.has(threadId)) {
      this.threadSubjects.set(threadId, subject);
    }
  }

  async getSubject(threadId: string): Promise<string | undefined> {
    if (this.state) {
      const subject = await this.state.get<string>(
        `i10:thread-subject:${threadId}`
      );
      return subject ?? undefined;
    }
    return this.threadSubjects.get(threadId);
  }

  private async getValue(key: string): Promise<string | undefined> {
    if (this.state) {
      return (await this.state.get<string>(key)) ?? undefined;
    }
    return this.values.get(key);
  }

  private async setValue(key: string, value: string): Promise<void> {
    if (this.state) {
      await this.state.set(key, value, STATE_TTL_MS);
      return;
    }
    this.values.set(key, value);
  }

  /**
   * Extract all candidate message IDs from In-Reply-To and References headers.
   * Handles both RFC 2822 whitespace-separated format and i10's
   * JSON-encoded array format (e.g. `["<id1>","<id2>"]`).
   */
  private extractMessageIds(
    inReplyTo: string | undefined,
    references: string | undefined
  ): string[] {
    const ids: string[] = [];

    if (references) {
      const trimmed = references.trim();
      if (trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            ids.push(...parsed.map((s: string) => s.trim()).filter(Boolean));
          }
        } catch {
          // Fall back to whitespace splitting if JSON parse fails
          ids.push(...trimmed.split(WHITESPACE_RE).filter(Boolean));
        }
      } else {
        ids.push(...trimmed.split(WHITESPACE_RE).filter(Boolean));
      }
    }

    if (inReplyTo) {
      const trimmed = inReplyTo.trim();
      if (trimmed && !ids.includes(trimmed)) {
        ids.push(trimmed);
      }
    }

    return ids;
  }
}
