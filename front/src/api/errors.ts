/** An API failure with the message to show as is (FastAPI `detail` is already in French). */
export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status (401, 422, 429, 502, 503…), 0 when the server could not be reached. */
    readonly status: number,
    /** The API's `code`, when a status has several causes (503 "service_busy"). */
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const FALLBACK = "Une erreur est survenue. Réessaie dans un instant.";
const OFFLINE = "Connexion impossible. Vérifie ton réseau et réessaie.";

/** FastAPI `detail`: a string from HTTPException, or a list from request validation. */
export function detailMessage(detail: unknown): string | null {
  if (typeof detail === "string") return detail || null;
  if (!Array.isArray(detail)) return null;
  const messages = detail
    .map((item) => (typeof item?.msg === "string" ? item.msg.replace(/^Value error, /, "") : ""))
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
    throw new ApiError(OFFLINE, 0);
  }
  if (!result.response.ok) {
    const body = result.error as { detail?: unknown; code?: unknown } | undefined;
    const code = typeof body?.code === "string" ? body.code : undefined;
    throw new ApiError(detailMessage(body?.detail) ?? FALLBACK, result.response.status, code);
  }
  return result.data as T;
}
