import { useEffect, useId, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth";
import { signInSchema, signUpSchema } from "@shared/validators/auth";
import { useConfig } from "./useConfig";

export function AuthScreen() {
  const fieldId = useId();
  const nameId = `${fieldId}-name`;
  const emailId = `${fieldId}-email`;
  const passwordId = `${fieldId}-password`;
  const { data: config, refetch: refetchConfig } = useConfig();
  // Unknown (still loading, or the request failed) counts as open: the server is the real gate.
  const signupOpen = config?.signupEnabled !== false;
  // When sign-ups are closed, someone holding a workspace invitation can still reach the form.
  const [haveInvite, setHaveInvite] = useState(false);
  const canSignUp = signupOpen || haveInvite;
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // If the admin closes sign-ups while this screen is open, leave the sign-up form.
  useEffect(() => {
    if (mode === "signup" && !canSignUp) setMode("signin");
  }, [mode, canSignUp]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "signup") {
      const parsed = signUpSchema.safeParse({ name, email, password });
      if (!parsed.success) {
        setError(parsed.error.issues[0]?.message ?? "Invalid signup details");
        return;
      }
      setSubmitting(true);
      const res = await authClient.signUp.email({
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
      });
      setSubmitting(false);
      if (res.error) {
        setError(res.error.message ?? "Could not create account");
        if ((res.error as { code?: string }).code === "SIGNUP_CLOSED") {
          setHaveInvite(false);
          void refetchConfig();
        }
      }
      return;
    }

    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid login details");
      return;
    }
    setSubmitting(true);
    const res = await authClient.signIn.email({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    setSubmitting(false);
    if (res.error) {
      setError(res.error.message ?? "Invalid email or password");
    }
  }

  return (
    <div className="mx-auto mt-12 max-w-md rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
      {canSignUp ? (
        <div className="mb-6 flex rounded-lg border border-slate-800 bg-slate-950 p-1">
        <button
          type="button"
          onClick={() => {
            setMode("signin");
            setError(null);
          }}
          className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
            mode === "signin"
              ? "bg-sky-600 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Sign In
        </button>
        {canSignUp && (
        <button
          type="button"
          onClick={() => {
            setMode("signup");
            setError(null);
          }}
          className={`flex-1 rounded-md py-1.5 text-sm font-medium transition ${
            mode === "signup"
              ? "bg-sky-600 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Create Account
        </button>
        )}
      </div>
      ) : null}

      <h2 className="text-lg font-semibold text-slate-100">
        {mode === "signin" ? "Welcome back to Superboard" : "Create your Superboard account"}
      </h2>
      <p className="mt-1 text-xs text-slate-400">
        {mode === "signin"
          ? "Sign in to access your workspaces and boards."
          : "Get started with a personal workspace in seconds."}
      </p>

      {!signupOpen && mode === "signin" && (
        <p className="mt-3 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-300" data-testid="signups-closed">
          Sign-ups are closed.{" "}
          <button
            type="button"
            className="font-medium text-sky-400 underline underline-offset-2 hover:text-sky-300"
            onClick={() => {
              setHaveInvite(true);
              setMode("signup");
              setError(null);
            }}
          >
            I have an invitation
          </button>
        </p>
      )}
      {!signupOpen && mode === "signup" && (
        <p className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200" data-testid="invite-only">
          Sign-ups are closed. You can only create an account with the email address your workspace invitation was sent to.{" "}
          <button
            type="button"
            className="font-medium text-sky-300 underline underline-offset-2"
            onClick={() => {
              setHaveInvite(false);
              setMode("signin");
              setError(null);
            }}
          >
            Back to sign in
          </button>
        </p>
      )}

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === "signup" && (
          <div>
            <label htmlFor={nameId} className="mb-1 block text-xs font-medium text-slate-300">
              Full Name
            </label>
            <input
              id={nameId}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ada Lovelace"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            />
          </div>
        )}

        <div>
          <label htmlFor={emailId} className="mb-1 block text-xs font-medium text-slate-300">
            Email
          </label>
          <input
            id={emailId}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ada@example.com"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
          />
        </div>

        <div>
          <label htmlFor={passwordId} className="mb-1 block text-xs font-medium text-slate-300">
            Password
          </label>
          <input
            id={passwordId}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-500 disabled:opacity-60"
        >
          {submitting
            ? "Please wait..."
            : mode === "signin"
              ? "Sign In"
              : "Create Account"}
        </button>
      </form>
    </div>
  );
}
