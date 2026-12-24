import type { z } from "zod";

/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly headers: Record<string, string>;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    headers: Record<string, string> = {},
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.headers = headers;
  }
}

export function rateLimited(seconds: number): HttpError {
  return new HttpError(429, "RATE_LIMITED", `Too many attempts. Try again in ${seconds} s`, {
    "retry-after": String(seconds),
  });
}

/** Checks a request body, or refuses the request with the first problem found. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join(".");
  throw new HttpError(400, "INVALID_INPUT", `${field ? `${field}: ` : ""}${issue?.message}`);
}
