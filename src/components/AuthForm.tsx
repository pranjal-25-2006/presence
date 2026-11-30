"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Logo } from "./ui";

export default function AuthForm({ mode, google, notice }: { mode: "login" | "signup"; google: boolean; notice?: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const signup = mode === "signup";

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const email = String(f.get("email") || "").trim();
    const password = String(f.get("password") || "");
    setError("");
    setBusy(true);
    const res = signup
      ? await authClient.signUp.email({ email, password, name: String(f.get("name") || "").trim() || email.split("@")[0] })
      : await authClient.signIn.email({ email, password });
    setBusy(false);
    if (res.error) {
      const m = res.error.message || "";
      setError(/invalid (email or )?password|credential/i.test(m) ? "Wrong email or password. Try again, or reset your password."
        : /already exists|already registered/i.test(m) ? "There's already an account with this email. Sign in instead."
        : /password.*(short|least)/i.test(m) ? "Use a password with at least 8 characters."
        : m || "That didn't work. Check your details and try again.");
      return;
    }
    router.push(signup ? "/onboarding" : "/home");
    router.refresh();
  }

  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-10"><Logo href="/" /></div>
        <h1 className="display mb-2 text-5xl">{signup ? "Start your brand" : "Welcome back"}</h1>
        <p className="mb-8 text-muted">{signup ? "Two minutes to set up. Then about 15 minutes a week." : "Sign in to this week's content."}</p>
        {notice && <p className="note mb-6" role="status">{notice}</p>}
        {google && (
          <>
            <button className="btn btn-ghost mb-4 w-full" onClick={() => authClient.signIn.social({ provider: "google", callbackURL: signup ? "/onboarding" : "/home" })}>
              Continue with Google
            </button>
            <p className="tag mb-4 text-center">or</p>
          </>
        )}
        <form onSubmit={onSubmit} className="grid gap-3" noValidate>
          {signup && (
            <label className="lab">Name<input name="name" className="field" autoComplete="name" /></label>
          )}
          <label className="lab">Email<input name="email" type="email" required className="field" autoComplete="email" /></label>
          <label className="lab">Password
            <input name="password" type={show ? "text" : "password"} required minLength={8} className="field" autoComplete={signup ? "new-password" : "current-password"} />
          </label>
          <div className="flex items-center justify-between gap-3 text-sm">
            <label className="flex items-center gap-2 text-muted"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show password</label>
            {!signup && <Link href="/forgot-password" className="text-text underline underline-offset-4">Forgot password?</Link>}
          </div>
          <p role="status" className="min-h-5 text-sm text-danger">{error}</p>
          <button className="btn btn-accent" disabled={busy}>{busy ? "One moment…" : signup ? "Create account" : "Sign in"}</button>
        </form>
        <p className="mt-6 text-sm text-muted">
          {signup ? "Already have an account? " : "New here? "}
          <Link href={signup ? "/login" : "/signup"} className="text-text underline underline-offset-4">{signup ? "Sign in" : "Create an account"}</Link>
        </p>
        {signup && <p className="mt-4 text-xs text-muted">By signing up you agree to the <Link href="/terms" className="underline">terms</Link> and <Link href="/privacy" className="underline">privacy policy</Link>.</p>}
      </div>
    </div>
  );
}
