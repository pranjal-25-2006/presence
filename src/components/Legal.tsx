import { Logo } from "./ui";

export default function Legal({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-8">
      <Logo href="/" />
      <h1 className="display mb-2 mt-12 text-5xl">{title}</h1>
      <p className="note mb-8">Draft for the MVP. Have a lawyer review before launch (India DPDP Act and GDPR).</p>
      <div className="grid gap-4 leading-relaxed text-muted [&_h2]:mt-4 [&_h2]:font-semibold [&_h2]:text-text">{children}</div>
    </div>
  );
}
