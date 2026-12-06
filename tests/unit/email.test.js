import { describe, expect, it, vi } from "vitest";
import {
  createMockEmailAdapter,
  createResendEmailAdapter,
  getEmailAdapter,
  resetMockEmailAdapter,
} from "@/infrastructure/email/index.js";
import { buildNotificationEmail } from "@/infrastructure/email/templates.js";

describe("email adapter", () => {
  it("uses the mock adapter when Resend is not configured", async () => {
    const adapter = getEmailAdapter({ env: {} });
    const result = await adapter.send({
      to: "user@example.com",
      subject: "Hello",
      text: "Body",
    });

    expect(adapter.driver).toBe("mock");
    expect(result.accepted).toBe(true);
  });

  it("records mock messages and resets them", async () => {
    const adapter = createMockEmailAdapter();
    await adapter.send({ to: "user@example.com", subject: "A", text: "A" });
    await adapter.send({ to: "user@example.com", subject: "B", text: "B" });

    expect(adapter.sent).toHaveLength(2);

    resetMockEmailAdapter(adapter);

    expect(adapter.sent).toHaveLength(0);
  });

  it("sends through Resend with the configured sender", async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ id: "resend-message-id" }),
    }));
    const adapter = createResendEmailAdapter({
      apiKey: "re_test_key",
      from: "Hire It <notifications@example.com>",
      fetchImpl,
    });
    const result = await adapter.send({
      to: "user@example.com",
      subject: "Booking confirmed",
      text: "Your booking is confirmed.",
    });

    expect(result).toEqual({
      provider: "resend",
      accepted: true,
      messageId: "resend-message-id",
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          authorization: "Bearer re_test_key",
        }),
      }),
    );
    const body = JSON.parse(fetchImpl.mock.calls[0][1].body);
    expect(body).toMatchObject({
      from: "Hire It <notifications@example.com>",
      to: ["user@example.com"],
      subject: "Booking confirmed",
      text: "Your booking is confirmed.",
    });
  });

  it("throws a sanitized error when Resend rejects the message", async () => {
    const adapter = createResendEmailAdapter({
      apiKey: "re_test_key",
      from: "notifications@example.com",
      fetchImpl: async () => ({
        ok: false,
        status: 422,
        json: async () => ({ message: "invalid recipient" }),
      }),
    });

    await expect(
      adapter.send({
        to: "user@example.com",
        subject: "Hello",
        text: "Body",
      }),
    ).rejects.toMatchObject({
      name: "EmailSendError",
      code: "EMAIL_SEND_FAILED",
      status: 422,
      message: "Email provider rejected the message (422).",
    });
  });
});

describe("notification email templates", () => {
  it("builds a text email with a notification link", () => {
    const content = buildNotificationEmail({
      type: "offer_accepted",
      title: "Your offer was accepted",
      body: "The customer accepted your offer.",
      appUrl: "https://hire-it.example.com",
    });

    expect(content).toEqual({
      template: "offer_accepted",
      subject: "Your offer was accepted",
      text: [
        "The customer accepted your offer.",
        "",
        "View notifications: https://hire-it.example.com/notifications",
      ].join("\n"),
    });
  });

  it("falls back to a generic body and omits an invalid app URL", () => {
    const content = buildNotificationEmail({
      type: "system",
      appUrl: "not a url",
    });

    expect(content.subject).toBe("New notification");
    expect(content.text).toBe("You have a new notification on Hire It.");
  });
});
