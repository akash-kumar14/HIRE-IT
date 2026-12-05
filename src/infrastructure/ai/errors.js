export class AiUnavailableError extends Error {
  constructor(message = "AI service is unavailable.") {
    super(message);
    this.name = "AiUnavailableError";
    this.code = "AI_UNAVAILABLE";
    this.status = 503;
  }
}

export class AiTimeoutError extends Error {
  constructor(message = "AI request timed out.") {
    super(message);
    this.name = "AiTimeoutError";
    this.code = "AI_TIMEOUT";
    this.status = 504;
  }
}

export class AiInvalidResponseError extends Error {
  constructor(message = "AI response was invalid.") {
    super(message);
    this.name = "AiInvalidResponseError";
    this.code = "AI_INVALID_RESPONSE";
    this.status = 502;
  }
}
