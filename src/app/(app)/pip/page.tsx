import PipChat from "@/components/pip/PipChat";
import { aiEnabled } from "@/lib/ai";
import { requireUser } from "@/lib/server";

export default async function PipPage() {
  const me = await requireUser();
  return <PipChat firstName={me.name.split(" ")[0] || "there"} ai={aiEnabled()} />;
}
