import { validateEnv } from "@/lib/config/env.js";
import {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
} from "./errors.js";
import {
  parseStructuredOutput,
  toGeminiSchema,
  validateStructuredValue,
} from "./structured-output.js";

export {
  AiInvalidResponseError,
  AiTimeoutError,
  AiUnavailableError,
  parseStructuredOutput,
  toGeminiSchema,
};

const DEFAULT_MODEL = "gemini-2.5-flash";
const DEFAULT_TIMEOUT_MS = 15000;
const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

const DEFAULT_MOCK_RESULT = Object.freeze({
  title: "Mock task",
  summary: "Mock AI interpretation for local development.",
  category: "general",
  primarySkill: null,
  skills: [],
  mode: "on_site",
  currency: "INR",
  budget: null,
  location: null,
  schedule: null,
  requirements: [],
  confidence: 0.5,
});

function normalizeTimeout(timeoutMs) {
  return Number.isFinite(timeoutMs) && timeoutMs > 0
    ? timeoutMs
    : DEFAULT_TIMEOUT_MS;
}

async function requestWithTimeout(fetchImpl, url, init, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchImpl(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (timedOut) {
      throw new AiTimeoutError();
    }

    if (error instanceof AiUnavailableError) {
      throw error;
    }

    throw new AiUnavailableError();
  } finally {
    clearTimeout(timer);
  }
}

function extractGeminiText(payload) {
  const candidate = payload?.candidates?.[0];

  if (!candidate) {
    const blockReason = payload?.promptFeedback?.blockReason;
    throw new AiInvalidResponseError(
      blockReason
        ? `AI response was blocked (${blockReason}).`
        : "AI response had no candidates.",
    );
  }

  const parts = candidate?.content?.parts ?? [];
  const text = parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("");

  if (text.trim().length === 0) {
    throw new AiInvalidResponseError("AI response was empty.");
  }

  return text;
}

function readUsage(payload) {
  const usage = payload?.usageMetadata ?? {};

  return {
    inputTokens: usage.promptTokenCount ?? null,
    outputTokens: usage.candidatesTokenCount ?? null,
    totalTokens: usage.totalTokenCount ?? null,
  };
}

function createGeminiAdapter({ env, fetchImpl }) {
  const { valid, values } = validateEnv(env);
  const apiKey = values.GEMINI_API_KEY;

  if (!valid || !apiKey) {
    throw new AiUnavailableError();
  }

  const model = values.GEMINI_MODEL || DEFAULT_MODEL;

  return {
    provider: "gemini",
    model,
    async generateStructured({
      prompt,
      systemPrompt = "",
      schema,
      timeoutMs,
    } = {}) {
      if (typeof prompt !== "string" || prompt.trim().length === 0) {
        throw new AiInvalidResponseError("A prompt is required.");
      }

      const body = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        ...(systemPrompt
          ? { systemInstruction: { parts: [{ text: systemPrompt }] } }
          : {}),
        generationConfig: {
          responseMimeType: "application/json",
          ...(schema ? { responseSchema: toGeminiSchema(schema) } : {}),
        },
      };

      const response = await requestWithTimeout(
        fetchImpl,
        `${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify(body),
        },
        normalizeTimeout(timeoutMs),
      );

      if (!response || !response.ok) {
        throw new AiUnavailableError(
          `AI provider returned ${response?.status ?? "no"} response.`,
        );
      }

      let payload;

      try {
        payload = await response.json();
      } catch {
        throw new AiInvalidResponseError("AI response was not valid JSON.");
      }

      const rawText = extractGeminiText(payload);
      const data = parseStructuredOutput(rawText, schema);

      return {
        data,
        provider: "gemini",
        model,
        usage: readUsage(payload),
        rawText,
      };
    },
  };
}

function createMockAdapter({ mockResult } = {}) {
  const result = mockResult ?? DEFAULT_MOCK_RESULT;

  return {
    provider: "mock",
    model: "mock",
    async generateStructured({ schema } = {}) {
      const data = JSON.parse(JSON.stringify(result));

      if (schema) {
        validateStructuredValue(data, schema);
      }

      return {
        data,
        provider: "mock",
        model: "mock",
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        rawText: JSON.stringify(data),
      };
    },
  };
}

export function getAiAdapter({
  env = process.env,
  fetchImpl = fetch,
  mockResult,
} = {}) {
  const driver = env.AI_DRIVER ?? "gemini";

  if (driver === "mock") {
    if (env.NODE_ENV === "production") {
      throw new AiUnavailableError();
    }

    return createMockAdapter({ mockResult });
  }

  if (driver !== "gemini") {
    throw new AiUnavailableError();
  }

  return createGeminiAdapter({ env, fetchImpl });
}
