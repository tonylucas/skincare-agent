import i18n from "@/i18n";

export type ServerParams = Record<string, unknown>;

/** An API failure with the message to show, already in the app's language. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status (401, 422, 429, 502, 503…), 0 when the server could not be reached. */
    readonly status: number,
    /** The API's `code` (`errors.server.<code>`): what the refusal is, whatever its language. */
    readonly code?: string,
    /** What fills the blanks of the code's text (`{ limit: 3 }`). */
    readonly params?: ServerParams,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const serverKey = (code: string) => `errors.server.${code}` as const;

/** Whether this front has a text for a server code (src/skincare/error_texts.py). */
export const isServerCode = (code: string) => i18n.exists(serverKey(code));

/** A server code's text in the app's language; null for a code this front does not know
 * yet, or a blank its params leave empty (the caller then has a better fallback). */
export function serverCodeText(code: string, params?: ServerParams): string | null {
  if (!isServerCode(code)) return null;
  // A key built at run time: the typed t() only takes literal keys.
  const text = String(i18n.t(serverKey(code) as never, params as never));
  return text.includes("{{") ? null : text;
}

/**
 * A failed job's `error`: a code, translated; an older row's French sentence, or the
 * sentence the model wrote for a doctor's sign, as is.
 */
export function serverText(value: string, params?: ServerParams): string {
  return serverCodeText(value, params) ?? (isServerCode(value) ? i18n.t("errors.fallback") : value);
}

/** FastAPI `detail`: a string from a refusal, or a list from request validation (each item
 * with the validator's code as `type`, its blanks in `ctx`). */
export function detailMessage(detail: unknown): string | null {
  if (typeof detail === "string") return detail || null;
  if (!Array.isArray(detail)) return null;
  const messages = detail
    .map((item) =>
      typeof item?.msg === "string"
        ? ((typeof item.type === "string" && serverCodeText(item.type, item.ctx)) ||
          item.msg.replace(/^Value error, /, ""))
        : "",
    )
    .filter(Boolean);
  return messages.length ? messages.join("\n") : null;
}

type Result<T> = { data?: T; error?: unknown; response: Response };

/** The data of an openapi-fetch call, or an ApiError: fits a queryFn or a mutationFn. */
export async function unwrap<T>(call: Promise<Result<T>>): Promise<T> {
  let result: Result<T>;
  try {
    result = await call;
  } catch {
    throw new ApiError(i18n.t("errors.offline"), 0);
  }
  if (!result.response.ok) {
    const body = result.error as { detail?: unknown; code?: unknown; params?: ServerParams } | undefined;
    const code = typeof body?.code === "string" ? body.code : undefined;
    // The code's text in the app's language; the server's French `detail` for a code too new.
    const message =
      (code && serverCodeText(code, body?.params)) || detailMessage(body?.detail) || i18n.t("errors.fallback");
    throw new ApiError(message, result.response.status, code, body?.params);
  }
  return result.data as T;
}
