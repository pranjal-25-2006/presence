// What the rest of the app asks of a video project. Locally (and on the video worker itself) it reads
// the project's folder; on the hosted web server it asks the worker (see src/lib/worker.ts).
import fs from "node:fs";
import { readEdits, readWorkJson, startEdit, transcriptText, type EditState } from "@/lib/jobs";
import { projectDir } from "@/lib/server";
import { viaWorker, workerCall } from "@/lib/worker";

export async function videoEdits(id: string): Promise<Record<string, EditState>> {
  return viaWorker() ? (await workerCall<{ edits: Record<string, EditState> }>("edits", { id })).edits : readEdits(id);
}

export async function videoStartEdit(id: string, clipNumber: number, message: string) {
  if (viaWorker()) await workerCall("startEdit", { id, clip: clipNumber, message });
  else await startEdit(id, clipNumber, message);
}

export async function videoTranscript(id: string): Promise<string> {
  return viaWorker() ? (await workerCall<{ text: string }>("transcript", { id })).text : transcriptText(id);
}

export async function videoWork<T>(id: string, name: "plan.json" | "words.json" | "render.json"): Promise<T | null> {
  return (viaWorker() ? (await workerCall<{ data: unknown }>("work", { id, name })).data : readWorkJson(id, name)) as T | null;
}

/** Deletes the projects' files (sources, renders) wherever they live. */
export async function videoRemove(ids: string[]) {
  if (!ids.length) return;
  if (viaWorker()) await workerCall("remove", { ids }).catch(() => {});
  else for (const id of ids) fs.rmSync(projectDir(id), { recursive: true, force: true });
}
