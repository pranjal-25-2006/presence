"use client";
import { useEffect, useRef, useState } from "react";
import type { PipState } from "./pipModel";

/**
 * Live 3D Pip. One WebGL canvas, paused offscreen and when the tab is hidden, DPR capped at 2.
 * Falls back to the PNG snapshot when WebGL is unavailable or the user prefers reduced motion
 * (then a single still frame is used, never an animation loop).
 */
export default function Pip3D({ state = "idle", follow = true, className = "", still = false, label = "Pip, the Presence assistant" }: {
  state?: PipState; follow?: boolean; className?: string; still?: boolean; label?: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setState(s: PipState): void } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => { api.current?.setState(state); }, [state]);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let disposed = false;
    let cleanup = () => {};
    (async () => {
      const THREE = await import("three");
      const { createPip, addLights } = await import("./pipModel");
      if (disposed) return;
      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: still });
      } catch {
        setFailed(true);
        return;
      }
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      el.appendChild(renderer.domElement);
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
      const scene = new THREE.Scene();
      addLights(scene);
      const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      camera.position.set(0, 0.25, 7);
      camera.lookAt(0, -0.1, 0);
      const pip = createPip();
      scene.add(pip.scene);
      pip.setState(state);
      api.current = pip;

      const resize = () => {
        const w = el.clientWidth || 1, h = el.clientHeight || 1;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(el);

      const clock = new THREE.Clock();
      let raf = 0;
      let visible = true;
      const frame = () => {
        const dt = Math.min(0.05, clock.getDelta());
        pip.update(clock.elapsedTime, dt);
        renderer.render(scene, camera);
        raf = requestAnimationFrame(frame);
      };
      const start = () => { if (!raf && visible && !document.hidden && !reduced && !still) { clock.getDelta(); raf = requestAnimationFrame(frame); } };
      const stop = () => { cancelAnimationFrame(raf); raf = 0; };
      if (reduced || still) { pip.update(0, 0.016, true); renderer.render(scene, camera); }
      else start();

      const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); else stop(); });
      io.observe(el);
      const onVis = () => (document.hidden ? stop() : start());
      document.addEventListener("visibilitychange", onVis);
      let last = 0;
      const onMove = (e: PointerEvent) => {
        if (!follow) return;
        const now = performance.now();
        if (now - last < 32) return; // throttle pointer work
        last = now;
        const r = el.getBoundingClientRect();
        pip.lookAt((e.clientX - (r.left + r.width / 2)) / (window.innerWidth / 2), -(e.clientY - (r.top + r.height / 2)) / (window.innerHeight / 2));
      };
      const onLeave = () => pip.lookAt(0, 0);
      window.addEventListener("pointermove", onMove, { passive: true });
      window.addEventListener("blur", onLeave);
      const onLost = (e: Event) => { e.preventDefault(); stop(); setFailed(true); };
      renderer.domElement.addEventListener("webglcontextlost", onLost);

      cleanup = () => {
        stop();
        io.disconnect();
        ro.disconnect();
        document.removeEventListener("visibilitychange", onVis);
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("blur", onLeave);
        renderer.domElement.removeEventListener("webglcontextlost", onLost);
        pip.dispose();
        renderer.dispose();
        renderer.domElement.remove();
        api.current = null;
      };
    })().catch(() => setFailed(true));
    return () => { disposed = true; cleanup(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [follow, still]);

  return (
    <div ref={host} className={`${/\b(absolute|fixed)\b/.test(className) ? "" : "relative"} ${className}`} role="img" aria-label={label}>
      {failed && <img src={`/pip/${state}.png?v=2`} alt="" className="h-full w-full object-contain" />}
    </div>
  );
}
