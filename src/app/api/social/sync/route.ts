import { syncAccounts, withProfile } from "@/lib/social";
import { apiUser, bad, unauthorized } from "@/lib/server";

// Refreshes the list of connected accounts (called after the user comes back from connecting one).
export async function POST() {
  const me = await apiUser();
  if (!me) return unauthorized();
  try {
    const accounts = await withProfile(me.id, me.name, (profileId) => syncAccounts(me.id, profileId));
    return Response.json({ accounts });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not load accounts.", 502);
  }
}
