import { createAuthClient } from "better-auth/react";
import { inferAdditionalFields } from "better-auth/client/plugins";

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "http://localhost:5173",
  // Teaches the client that the user has a platform role (see users.role on the server).
  plugins: [inferAdditionalFields({ user: { role: { type: "string", input: false }, disabled: { type: "boolean", input: false } } })],
});

/** The platform role of a signed-in user: anything but "admin" is a normal user. */
export const isPlatformAdmin = (user: { role?: string | null } | null | undefined): boolean => user?.role === "admin";
