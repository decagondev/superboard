import { hc } from "hono/client";
import type { AppType } from "../../worker";

/**
 * End-to-end typed Hono RPC client.
 * Usage: const res = await api.api.health.$get();
 */
export const api = hc<AppType>("/");
