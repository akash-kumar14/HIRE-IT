import { describe, expect, it } from "vitest";
import {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
  getAiAdapter,
  parseStructuredOutput,
  toGeminiSchema,
} from "@/infrastructure/ai/index.js";

const GEMINI_ENV = {
  AI_DRIVER: "gemini",
  GEMINI_API_KEY: "test-key",
  GEMINI_MODEL: "gemini-test",
  NODE_ENV: "test",
};

const TASK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "skills"],
  properties: {
    title: { type: "string", minLength: 1 },
    skills: { type: "array", items: { type: "string" } },
  },
};

function geminiResponse({ text, status = 200, ok = true, usageMetadata } = {}) {
  return {
    ok,
    status,
    async json() {
      return {
        candidates: [{ content: { parts: [{ text }] } }],
        usageMetadata,
      };
    },
  };
}

describe("structured output parsing", () => {
  it("parses and validates a matching payload", () => {
    const value = parseStructuredOutput(
      JSON.stringify({ title: "Fix sink", skills: ["plumbing"] }),
      TASK_SCHEMA,
    );

    expect(value).toEqual({ title: "Fix sink", skills: ["plumbing"] });
  });

  it("rejects malformed JSON", () => {
    expect(() => parseStructuredOutput("{not json", TASK_SCHEMA)).toThrow(
      AiInvalidResponseError,
    );
  });

  it("rejects payloads missing required properties", () => {
    expect(() =>
      parseStructuredOutput(JSON.stringify({ title: "Fix sink" }), TASK_SCHEMA),
    ).toThrow(AiInvalidResponseError);
  });

  it("rejects payloads with the wrong value type", () => {
    expect(() =>
      parseStructuredOutput(
        JSON.stringify({ title: "Fix sink", skills: "plumbing" }),
        TASK_SCHEMA,
      ),
    ).toThrow(AiInvalidResponseError);
  });

  it("rejects unexpected properties when additionalProperties is false", () => {
    expect(() =>
      parseStructuredOutput(
        JSON.stringify({ title: "Fix sink", skills: [], extra: true }),
        TASK_SCHEMA,
      ),
    ).toThrow(AiInvalidResponseError);
  });

  it("reduces a schema to the Gemini-supported subset", () => {
    expect(toGeminiSchema(TASK_SCHEMA)).toEqual({
      type: "object",
      required: ["title", "skills"],
      properties: {
        title: { type: "string" },
        skills: { type: "array", items: { type: "string" } },
      },
    });
  });
});

describe("gemini adapter", () => {
  it("fails closed when the API key is missing", () => {
    expect(() => getAiAdapter({ env: { AI_DRIVER: "gemini" } })).toThrow(
      AiUnavailableError,
    );
  });

  it("sends a structured Gemini request and parses the response", async () => {
    const calls = [];
    const adapter = getAiAdapter({
      env: GEMINI_ENV,
      fetchImpl: async (url, init) => {
        calls.push({ url, init });
        return geminiResponse({
          text: JSON.stringify({ title: "Fix sink", skills: ["plumbing"] }),
          usageMetadata: {
            promptTokenCount: 12,
            candidatesTokenCount: 8,
            totalTokenCount: 20,
          },
        });
      },
    });

    const result = await adapter.generateStructured({
      prompt: "My kitchen sink is leaking",
      systemPrompt: "Extract task details.",
      schema: TASK_SCHEMA,
    });

    expect(adapter.provider).toBe("gemini");
    expect(result.data).toEqual({ title: "Fix sink", skills: ["plumbing"] });
    expect(result.usage).toEqual({
      inputTokens: 12,
      outputTokens: 8,
      totalTokens: 20,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent",
    );
    expect(calls[0].init.headers["x-goog-api-key"]).toBe("test-key");

    const body = JSON.parse(calls[0].init.body);
    expect(body.contents[0].parts[0].text).toBe("My kitchen sink is leaking");
    expect(body.systemInstruction.parts[0].text).toBe("Extract task details.");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toEqual(
      toGeminiSchema(TASK_SCHEMA),
    );
  });

  it("rejects schema-invalid provider output", async () => {
    const adapter = getAiAdapter({
      env: GEMINI_ENV,
      fetchImpl: async () =>
        geminiResponse({ text: JSON.stringify({ title: "Fix sink" }) }),
    });

    await expect(
      adapter.generateStructured({ prompt: "leak", schema: TASK_SCHEMA }),
    ).rejects.toBeInstanceOf(AiInvalidResponseError);
  });

  it("maps non-success responses to an unavailable error", async () => {
    const adapter = getAiAdapter({
      env: GEMINI_ENV,
      fetchImpl: async () => ({ ok: false, status: 500 }),
    });

    await expect(
      adapter.generateStructured({ prompt: "leak", schema: TASK_SCHEMA }),
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("aborts a slow request and raises a timeout error", async () => {
    const adapter = getAiAdapter({
      env: GEMINI_ENV,
      fetchImpl: (url, init) =>
        new Promise((resolve, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
    });

    await expect(
      adapter.generateStructured({
        prompt: "leak",
        schema: TASK_SCHEMA,
        timeoutMs: 10,
      }),
    ).rejects.toBeInstanceOf(AiTimeoutError);
  });
});

describe("mock adapter", () => {
  it("returns a deterministic, schema-valid interpretation", async () => {
    const adapter = getAiAdapter({
      env: { AI_DRIVER: "mock", NODE_ENV: "test" },
      mockResult: { title: "Mock task", skills: [] },
    });

    const result = await adapter.generateStructured({ schema: TASK_SCHEMA });

    expect(adapter.provider).toBe("mock");
    expect(result.data).toEqual({ title: "Mock task", skills: [] });
    expect(result.usage.totalTokens).toBe(0);
  });

  it("is refused in production", () => {
    expect(() =>
      getAiAdapter({ env: { AI_DRIVER: "mock", NODE_ENV: "production" } }),
    ).toThrow(AiUnavailableError);
  });
});
