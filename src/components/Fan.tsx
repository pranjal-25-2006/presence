"use client";
import { useEffect, useState } from "react";

// One idea fans out into a post, a carousel, a video and a quote card.
export default function Fan() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOpen(true), 450);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={`fan ${open ? "open" : ""}`} aria-label="One idea becomes a post, a carousel, a video and a quote card" role="img">
      <div className="fan-card fan-a">
        <p className="tag mb-3 !text-[.6rem]">LinkedIn post</p>
        <p className="text-[.8rem] font-semibold leading-snug sm:text-sm">I hired too fast in year one.</p>
        <div className="mt-3 grid gap-1.5">{[90, 75, 85, 60, 70].map((w, i) => <i key={i} className="block h-1.5 rounded bg-line" style={{ width: `${w}%` }} />)}</div>
      </div>
      <div className="fan-card fan-b" style={{ background: "var(--accent)", color: "var(--on-accent)", borderColor: "var(--accent)" }}>
        <p className="mb-3 font-mono text-[.6rem] tracking-widest opacity-70">CAROUSEL · 1/8</p>
        <p className="display text-2xl sm:text-3xl">5 hiring mistakes</p>
        <p className="mt-2 text-xs opacity-70">Swipe →</p>
      </div>
      <div className="fan-card fan-c">
        <p className="tag mb-3 !text-[.6rem]">Video · 4:5</p>
        <div className="mx-auto mt-1 h-16 w-16 rounded-full bg-[radial-gradient(circle_at_50%_40%,#cdb7a6_0_34%,#2a2a31_35%)] sm:h-20 sm:w-20" />
        <p className="display mt-3 text-center text-base sm:text-lg">HIRE <span className="text-accent">SLOW</span></p>
        <p className="mt-2 w-fit bg-accent px-1.5 text-[.6rem] font-bold text-[var(--on-accent)]">Your Name</p>
      </div>
      <div className="fan-card fan-d">
        <p className="serif text-5xl leading-none text-accent">“</p>
        <p className="serif text-base leading-tight sm:text-xl">The best hire is the one you were scared to wait for.</p>
      </div>
      <div className="fan-card fan-idea grid place-content-center text-center">
        <p className="tag mb-2">One idea</p>
        <p className="text-sm font-semibold">What I learned hiring my first ten people</p>
      </div>
    </div>
  );
}
