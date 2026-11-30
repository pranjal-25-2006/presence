"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Logo } from "./ui";

function Shell({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-10"><Logo href="/" /></div>
        <h1 className="display mb-2 text-4xl sm:text-5xl">{title}</h1>
        <p className="mb-8 text-muted">{sub}</p>
        {children}
        <p className="mt-6 text-sm text-muted"><Link href="/login" className="text-text underline underline-offset-4">Back to sign in</Link></p>
      </div>
    </div>
  );
}

/** Step 1: ask for the email, send the link. */
export function ForgotPassword({ emailOn }: { emailOn: boolean }) {
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!emailOn) {
    return (
      <Shell title="Forgot your password?" sub="Resetting by email isn't switched on for this site yet.">
        <p className="note">Write to the person who runs this site and they can reset it for you.</p>
      </Shell>
    );
  }
  if (sent) {
    return (
      <Shell title="Check your email" sub={`If ${sent} has an account, a link to choose a new password is on its way.`}>
        <p className="note">It can take a minute. Look in spam too. The link works for one hour.</p>
      </Shell>
    );
  }
  return (
    <Shell title="Forgot your password?" sub="Type your email and we'll send you a link to choose a new one.">
      <form className="grid gap-3" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get("email") || "").trim();
        if (!/^\S+@\S+\.\S+$/.test(email)) { setError("Type the email you signed up with."); return; }
        setBusy(true); setError("");
        const res = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
        setBusy(false);
        // same answer whether or not the account exists, so nobody can test which emails have accounts
        if (res.error && res.error.status !== 404) { setError("That didn't go through. Try again in a minute."); return; }
        setSent(email);
      }}>
        <label className="lab">Email<input name="email" type="email" required className="field" autoComplete="email" autoFocus /></label>
        <p role="status" className="min-h-5 text-sm text-danger">{error}</p>
        <button className="btn btn-accent" disabled={busy}>{busy ? "Sending…" : "Send me a link"}</button>
      </form>
    </Shell>
  );
}

/** Step 2: the link from the email lands here with ?token=… */
export function ResetPassword({ token, invalid }: { token: string; invalid: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState(false);
  if (invalid || !token) {
    return (
      <Shell title="That link has expired" sub="Reset links work once, for one hour.">
        <Link href="/forgot-password" className="btn btn-accent w-full">Send a new link</Link>
      </Shell>
    );
  }
  return (
    <Shell title="Choose a new password" sub="At least 8 characters.">
      <form className="grid gap-3" noValidate onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const pw = String(f.get("password") || "");
        if (pw.length < 8) { setError("Use at least 8 characters."); return; }
        if (pw !== String(f.get("again") || "")) { setError("The two passwords don't match."); return; }
        setBusy(true); setError("");
        const res = await authClient.resetPassword({ newPassword: pw, token });
        setBusy(false);
        if (res.error) { setError(/token/i.test(res.error.message ?? "") ? "That link has expired. Ask for a new one." : res.error.message || "That didn't work. Try again."); return; }
        router.push("/login?reset=1");
      }}>
        <label className="lab">New password<input name="password" type={show ? "text" : "password"} required minLength={8} className="field" autoComplete="new-password" autoFocus /></label>
        <label className="lab">Type it again<input name="again" type={show ? "text" : "password"} required minLength={8} className="field" autoComplete="new-password" /></label>
        <label className="flex items-center gap-2 text-sm text-muted"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />Show password</label>
        <p role="status" className="min-h-5 text-sm text-danger">{error}</p>
        <button className="btn btn-accent" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
      </form>
    </Shell>
  );
}
