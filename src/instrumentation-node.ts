import { dbReady } from "@/db";
import { startPublisher } from "@/lib/publish";

// serverless hosts (Vercel) freeze between requests: /api/cron runs the same pass there
if (process.env.PUBLISHER !== "off" && !process.env.VERCEL) {
  void dbReady.then(() => startPublisher());
}
