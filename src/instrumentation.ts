// Runs once when the server starts. In dev and single-server deployments it starts the auto-post loop.
// With several servers, set PUBLISHER=off on all but one (or run tick() from a cron/worker instead).
export async function register() {
  // the inline NEXT_RUNTIME check lets the edge build drop the Node-only import entirely
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}
