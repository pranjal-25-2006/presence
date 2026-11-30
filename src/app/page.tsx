import { redirect } from "next/navigation";
import Landing from "@/components/landing/Landing";
import { getSession } from "@/lib/auth";
import { dbReady } from "@/db";

export default async function Home() {
  await dbReady;
  if (await getSession()) redirect("/home");
  return <Landing />;
}
