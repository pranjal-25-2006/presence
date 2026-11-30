import AuthForm from "@/components/AuthForm";
import { googleEnabled } from "@/lib/auth";

export default function Signup() {
  return <AuthForm mode="signup" google={googleEnabled} />;
}
