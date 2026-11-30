# Video worker: making video editing work on the live site

Vercel can't run the video engine (Whisper, ffmpeg, Python), so videos are cut on a second
machine called the video worker. It is this same app, packed with everything the engine needs
in the `Dockerfile`. The live site sends all video work to it. Everything else stays on Vercel.

## 1. Host the worker

Any host that runs a Dockerfile and gives you a persistent disk works, for example Railway,
Render, Fly.io or a small VPS. Give it at least 4 GB of RAM (8 GB is better). Videos are
transcribed on the CPU, so more cores means faster edits.

- Build from this repository (it finds the `Dockerfile` by itself).
- Mount a persistent disk at `/data` (uploaded and edited videos live there).
- Expose port `3100` and give it a public https address, e.g. `https://presence-worker.example.com`.

## 2. Worker settings (environment variables on the worker)

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the same Neon URL Vercel uses |
| `BETTER_AUTH_SECRET` | the same value Vercel uses |
| `BETTER_AUTH_URL` | the live site's address (the same value Vercel uses) |
| `WORKER_SECRET` | a long random string, e.g. from `openssl rand -hex 32` |
| `ANTHROPIC_API_KEY` | the same key Vercel uses (the engine uses it to pick the best moments) |
| `WHISPER_MODEL` | optional: `small` by default; `medium` or `large-v3` are more accurate but slower |

## 3. Live site settings (environment variables on Vercel)

| Name | Value |
| --- | --- |
| `VIDEO_WORKER_URL` | the worker's https address from step 1 |
| `WORKER_SECRET` | the same random string as on the worker |

Then redeploy on Vercel. Settings → "For the site owner" should show **Video editing: on**.

## How it fits together

- The browser's video requests (`/api/projects/*`, `/api/files/*`) are forwarded to the worker
  by a rewrite in `next.config.ts`. Because both share the database and auth secret, the user
  stays signed in.
- When Vercel needs something from a video (a transcript, an edit, the finished file to post),
  it asks the worker at `/api/worker` with `WORKER_SECRET`.
- Uploads go straight to the worker, so Vercel's 4.5 MB upload limit doesn't apply to videos.
