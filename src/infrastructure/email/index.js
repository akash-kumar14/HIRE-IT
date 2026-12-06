const RESEND_ENDPOINT = "https://api.resend.com/emails";

export class EmailSendError extends Error {
  constructor(message = "Email delivery failed.", status = null) {
    super(message);
    this.name = "EmailSendError";
    this.code = "EMAIL_SEND_FAILED";
    this.status = status;
  }
}

export function createMockEmailAdapter() {
  const sent = [];

  return {
    driver: "mock",
    sent,
    async send(message) {
      sent.push(message);

      return {
        provider: "mock",
        accepted: true,
        messageId: `mock-${sent.length}`,
      };
    },
  };
}

export function resetMockEmailAdapter(adapter) {
  if (Array.isArray(adapter?.sent)) {
    adapter.sent.length = 0;
  }
}

export function createResendEmailAdapter({
  apiKey,
  from,
  fetchImpl = globalThis.fetch,
  timeoutMs = 10_000,
} = {}) {
  if (!apiKey || !from) {
    throw new EmailSendError("Resend is not configured.");
  }

  if (typeof fetchImpl !== "function") {
    throw new EmailSendError("Fetch is not available.");
  }

  return {
    driver: "resend",
    async send(message) {
      if (!message?.to || !message?.subject || !message?.text) {
        throw new EmailSendError("Email message is incomplete.", 400);
      }

      const response = await fetchImpl(RESEND_ENDPOINT, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          text: message.text,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      let payload = null;

      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        throw new EmailSendError(
          `Email provider rejected the message (${response.status}).`,
          response.status,
        );
      }

      return {
        provider: "resend",
        accepted: true,
        messageId: payload?.id ?? null,
      };
    },
  };
}

export function getEmailAdapter({
  env = process.env,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (env.RESEND_API_KEY && env.EMAIL_FROM) {
    return createResendEmailAdapter({
      apiKey: env.RESEND_API_KEY,
      from: env.EMAIL_FROM,
      fetchImpl,
    });
  }

  return createMockEmailAdapter();
}
