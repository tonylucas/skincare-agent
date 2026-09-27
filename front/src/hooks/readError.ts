import { ApiError } from "@/api/errors";

/** A failed Supabase read, as the message screens show (status 0: not an API refusal). */
export const readError = () => new ApiError("Tes données n’ont pas pu être chargées. Réessaie.", 0);
