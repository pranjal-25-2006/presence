"use client";
import Pip3D from "@/components/pip/Pip3D";
import type { PipState } from "@/components/pip/pipModel";

const POSES: PipState[] = ["idle", "thinking", "happy", "wave", "talk"];

export default function PipLab() {
  return (
    <div className="flex flex-wrap gap-4 p-6" style={{ background: "transparent" }}>
      <div className="w-full"><Pip3D className="h-[420px] w-[420px]" state="wave" label="Pip live" /></div>
      {POSES.map((p) => (
        <figure key={p} className="grid gap-2">
          <div data-pose={p} style={{ width: 512, height: 512 }}><Pip3D state={p} still follow={false} className="h-full w-full" label={p} /></div>
          <figcaption className="tag">{p}</figcaption>
        </figure>
      ))}
    </div>
  );
}
