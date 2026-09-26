import createClient, { type Middleware } from "openapi-fetch";

import { env } from "@/lib/env";
import { supabase } from "@/lib/supabase";

import type { paths } from "./schema";

// Read per request: supabase-js refreshes the token, a cached copy would expire.
const bearer: Middleware = {
  async onRequest({ request }) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) request.headers.set("Authorization", `Bearer ${token}`);
    return request;
  },
};

/** Typed client of the FastAPI server: every write goes through it. Wrap calls in `unwrap`. */
export const api = createClient<paths>({ baseUrl: env.apiUrl });
api.use(bearer);
