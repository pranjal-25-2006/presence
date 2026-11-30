import { ForgotPassword } from "@/components/PasswordReset";
import { emailEnabled } from "@/lib/email";

export const dynamic = "force-dynamic";
export const metadata = { title: "Forgot password · Presence" };

export default function Page() {
  return <ForgotPassword emailOn={emailEnabled()} />;
}
