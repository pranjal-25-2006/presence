import { notFound } from "next/navigation";
import PipLab from "./PipLab";

// Development only: every Pip pose on a transparent background, used by scripts/render-pip.mjs.
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <PipLab />;
}
