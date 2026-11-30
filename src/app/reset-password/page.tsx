import { ResetPassword } from "@/components/PasswordReset";

export const metadata = { title: "New password · Presence" };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return <ResetPassword token={token ?? ""} invalid={!!error} />;
}
