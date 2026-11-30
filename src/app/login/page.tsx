import AuthForm from "@/components/AuthForm";
import { googleEnabled } from "@/lib/auth";

export default async function Login({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  return <AuthForm mode="login" google={googleEnabled} notice={reset ? "Password changed. Sign in with your new password." : undefined} />;
}
