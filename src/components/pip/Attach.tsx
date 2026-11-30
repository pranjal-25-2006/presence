"use client";
// File attachments for Pip's prompt boxes: documents and images upload right away (so Pip can read them),
// videos stay in the browser until you send (they become a new edit).
import { Icon as Iconify } from "@iconify/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_UPLOAD_BYTES, shrinkImage } from "@/lib/client";

export type Att = { key: string; name: string; kind: "doc" | "image" | "video"; file: File; id?: string; state: "uploading" | "ready" | "error"; error?: string; preview?: string };

const DOC = /\.(pdf|docx|txt|md|markdown|csv|tsv|json|html?|rtf|srt|vtt)$/i;
export const ACCEPT = "video/*,image/png,image/jpeg,image/webp,image/gif,.pdf,.docx,.txt,.md,.csv,.json,.html,.rtf,.srt,.vtt";

function kindOf(f: File): Att["kind"] | null {
  if (f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name)) return "video";
  if (/^image\/(png|jpeg|webp|gif)$/.test(f.type)) return "image";
  if (DOC.test(f.name)) return "doc";
  return null;
}

export function useAttach() {
  const [items, setItems] = useState<Att[]>([]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = useCallback((list: FileList | File[] | null) => {
    for (const file of Array.from(list ?? []).slice(0, 12)) {
      const kind = kindOf(file);
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`;
      if (!kind) {
        setItems((x) => [...x, { key, name: file.name, kind: "doc", file, state: "error", error: "Not supported" }]);
        continue;
      }
      const preview = kind === "image" || kind === "video" ? URL.createObjectURL(file) : undefined;
      if (preview) urls.current.push(preview);
      setItems((x) => [...x, { key, name: file.name, kind, file, state: kind === "video" ? "ready" : "uploading", preview }]);
      if (kind === "video") continue;
      void (async () => {
        try {
          const body = kind === "image" ? await shrinkImage(file) : file;
          if (body.size > MAX_UPLOAD_BYTES) throw new Error("Over 4 MB");
          const r = await fetch(`/api/attachments?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": file.type || "application/octet-stream" }, body });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || (r.status === 413 ? "Over 4 MB" : "Upload failed"));
          setItems((x) => x.map((a) => (a.key === key ? { ...a, id: j.id, state: "ready" } : a)));
        } catch (e) {
          setItems((x) => x.map((a) => (a.key === key ? { ...a, state: "error", error: (e as Error).message } : a)));
        }
      })();
    }
  }, []);
  const remove = useCallback((key: string) => setItems((x) => x.filter((a) => a.key !== key)), []);
  const clear = useCallback(() => setItems([]), []);
  const ready = items.filter((a) => a.state === "ready");
  return {
    items, add, remove, clear,
    uploading: items.some((a) => a.state === "uploading"),
    ids: ready.filter((a) => a.id).map((a) => a.id!),
    videos: ready.filter((a) => a.kind === "video").map((a) => a.file),
    named: ready.map((a) => ({ name: a.name, kind: a.kind })),
  };
}

/** The "+" button (with its hidden file picker). */
export function AttachButton({ onFiles, disabled }: { onFiles: (f: FileList | null) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="c-icon !h-9 !w-9 flex-none" onClick={() => input.current?.click()} disabled={disabled} aria-label="Attach files" title="Attach a video, document or image">
        <Iconify icon="solar:paperclip-linear" className="h-[1.1rem] w-[1.1rem]" />
      </button>
      <input ref={input} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { onFiles(e.target.files); e.target.value = ""; }} />
    </>
  );
}

const ICON = { doc: "solar:document-text-linear", image: "solar:gallery-linear", video: "solar:videocamera-record-linear" } as const;

/** Attached files as chips inside the box. */
export function AttachChips({ items, remove }: { items: Att[]; remove: (key: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="c-att !pb-1.5">
      {items.map((a) => (
        <div key={a.key} className={`c-file ${a.state === "error" ? "!border-[var(--danger)]" : ""}`} title={a.error ?? a.name}>
          {a.kind === "image" && a.preview ? <img src={a.preview} alt="" className="c-thumb" />
            : a.kind === "video" && a.preview ? <video src={`${a.preview}#t=0.5`} muted playsInline preload="metadata" aria-hidden />
            : <span className="c-thumb grid place-items-center"><Iconify icon={ICON[a.kind]} className="h-5 w-5 text-muted" /></span>}
          <span className="min-w-0"><b>{a.name}</b><small>{a.state === "uploading" ? "Reading…" : a.state === "error" ? a.error : a.kind === "video" ? "Video · becomes a new edit" : a.kind === "image" ? "Image" : "Document"}</small></span>
          <button type="button" className="c-x" onClick={() => remove(a.key)} aria-label={`Remove ${a.name}`}>✕</button>
        </div>
      ))}
    </div>
  );
}

/** Drag-and-drop handlers for a box, plus whether a drag is over it. */
export function useDrop(onFiles: (f: FileList) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragEnter: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOver(true); } },
      onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); },
      onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); },
      onDrop: (e: React.DragEvent) => { if (e.dataTransfer.files.length) { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); } },
    },
  };
}
