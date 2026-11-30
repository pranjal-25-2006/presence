import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { headers } from "next/headers";
import { db, schema } from "@/db";
import { emailEnabled, sendEmail } from "@/lib/email";

export const googleEnabled = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: { user: schema.user, session: schema.session, account: schema.account, verification: schema.verification },
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    // "Forgot password?": a link valid for one hour, sent by email (Resend). Old sessions are signed out after a reset.
    resetPasswordTokenExpiresIn: 3600,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      if (!emailEnabled()) {
        console.warn(`password reset asked for ${user.email}, but email isn't set up (RESEND_API_KEY, EMAIL_FROM)`);
        if (process.env.NODE_ENV !== "production") console.warn(`dev only, reset link: ${url}`);
        return;
      }
      const first = (user.name || "").split(" ")[0] || "there";
      await sendEmail(user.email, "Reset your Presence password", [
        `Hi ${first},`,
        "",
        "Someone (hopefully you) asked to reset your Presence password. Open this link to choose a new one:",
        "",
        url,
        "",
        "The link works for one hour. If you didn't ask for this, ignore this email: your password stays the same.",
      ].join("\n"));
    },
  },
  // Google sign-in switches on when both env vars are set (see .env.example)
  socialProviders: googleEnabled
    ? { google: { clientId: process.env.GOOGLE_CLIENT_ID!, clientSecret: process.env.GOOGLE_CLIENT_SECRET! } }
    : {},
  plugins: [nextCookies()],
});

export async function getSession() {
  return auth.api.getSession({ headers: await headers() });
}
