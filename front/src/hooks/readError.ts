import { ApiError } from "@/api/errors";
import i18n from "@/i18n";

/** A failed Supabase read, as the message screens show (status 0: not an API refusal). */
export const readError = () => new ApiError(i18n.t("errors.readFailed"), 0);
