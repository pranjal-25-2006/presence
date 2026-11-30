import AuthForm from "@/components/AuthForm";
import { googleEnabled } from "@/lib/auth";

export default function Login() {
  return <AuthForm mode="login" google={googleEnabled} />;
}
