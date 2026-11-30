"use client";
import { Fragment, useEffect } from "react";

/** A heading split into words for a staggered reveal. The accessible name stays whole; words are decorative. */
export function Words({ text, className = "", as: Tag = "h2", accent }: { text: string; className?: string; as?: "h1" | "h2" | "p"; accent?: string }) {
  return (
    <Tag className={`split ${className}`} aria-label={text}>
      <span aria-hidden>
        {text.split(" ").map((w, i, all) => (
          <Fragment key={i}>
            <span className="split-w"><span className={`split-i ${accent && w.replace(/[^\w']/g, "").toLowerCase() === accent ? "serif normal-case text-accent" : ""}`}>{w}</span></span>
            {i < all.length - 1 ? " " : ""}
          </Fragment>
        ))}
      </span>
    </Tag>
  );
}

/**
 * One smooth-scroll engine (Lenis) driving GSAP ScrollTrigger, plus the page's reveal choreography.
 * Under prefers-reduced-motion nothing is initialised: content renders in its final state.
 */
export function useLandingMotion() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cleanup = () => {};
    let dead = false;
    (async () => {
      const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger"), import("lenis")]);
      if (dead) return;
      gsap.registerPlugin(ScrollTrigger);
      const lenis = new Lenis({ lerp: 0.11, smoothWheel: true });
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (t: number) => lenis.raf(t * 1000);
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const ctx = gsap.context(() => {
        // hero intro: nav and CTA are usable from the first frame; only decoration animates in
        const intro = gsap.timeline({ defaults: { ease: "power4.out" } });
        intro.from(".hero .split-i", { yPercent: 115, duration: 1.1, stagger: 0.06 })
          .from(".hero-sub", { y: 18, opacity: 0, duration: 0.8 }, "-=0.7")
          .from(".hero-cta > *", { y: 14, opacity: 0, duration: 0.6, stagger: 0.08 }, "-=0.6")
          .from(".hero-stage", { scale: 0.92, opacity: 0, duration: 1.2 }, 0.2)
          .from(".orbit-card", { opacity: 0, z: -200, duration: 1, stagger: 0.12 }, 0.6);

        // section headings: word by word as they enter
        gsap.utils.toArray<HTMLElement>(".reveal .split").forEach((h) => {
          gsap.from(h.querySelectorAll(".split-i"), { yPercent: 115, duration: 0.9, ease: "power4.out", stagger: 0.05, scrollTrigger: { trigger: h, start: "top 85%" } });
        });
        gsap.utils.toArray<HTMLElement>(".reveal-up").forEach((el) => {
          gsap.from(el, { y: 40, opacity: 0, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 88%" } });
        });
        // formats: slides fan in with depth
        gsap.from(".fmt-card", { y: 80, rotateX: -18, opacity: 0, duration: 1, ease: "power3.out", stagger: 0.1, scrollTrigger: { trigger: ".fmt-row", start: "top 80%" } });
        // the big closing line scrubs slightly with scroll
        gsap.fromTo(".outro-line", { xPercent: 6 }, { xPercent: -6, ease: "none", scrollTrigger: { trigger: ".outro", start: "top bottom", end: "bottom top", scrub: true } });
      });

      // refresh measurements once fonts and media settle
      document.fonts?.ready.then(() => ScrollTrigger.refresh());
      const onLoad = () => ScrollTrigger.refresh();
      window.addEventListener("load", onLoad);

      cleanup = () => {
        window.removeEventListener("load", onLoad);
        ctx.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
      };
    })();
    return () => { dead = true; cleanup(); };
  }, []);
}

/** Calls fn(index) as each [data-step] scrolls past the middle of the screen (no smooth-scroll dependency). */
export function useStepObserver(selector: string, fn: (i: number) => void) {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) fn(Number((e.target as HTMLElement).dataset.step));
    }, { rootMargin: "-45% 0px -45% 0px" });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selector]);
}
