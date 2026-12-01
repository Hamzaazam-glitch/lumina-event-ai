"use client";

import { useEffect, useRef } from "react";

interface StarNode {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gold: boolean;
}

export function SpatialMeshBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let pointerX = 0;
    let pointerY = 0;
    let smoothX = 0;
    let smoothY = 0;
    let orbitAngle = 0;

    const nodes: StarNode[] = Array.from({ length: 42 }, (_, idx) => ({
      x: (Math.random() - 0.5) * 980,
      y: (Math.random() - 0.5) * 580,
      z: Math.random() * 480 + 110,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.18,
      vz: (Math.random() - 0.5) * 0.2,
      gold: idx % 3 === 0,
    }));

    function resize() {
      if (!canvas) return;
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame(animate: boolean) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      if (animate) {
        orbitAngle += 0.0025;
      }

      // Layered Deep Obsidian, Emerald, and Burnished Gold ambient glows
      const emeraldGlow = ctx.createRadialGradient(
        width * 0.72 + smoothX * 70,
        height * 0.26 + smoothY * 45,
        24,
        width * 0.72,
        height * 0.3,
        Math.max(width, height) * 0.52
      );
      emeraldGlow.addColorStop(0, "rgba(16, 185, 129, 0.14)");
      emeraldGlow.addColorStop(0.5, "rgba(16, 185, 129, 0.04)");
      emeraldGlow.addColorStop(1, "rgba(10, 13, 12, 0)");
      ctx.fillStyle = emeraldGlow;
      ctx.fillRect(0, 0, width, height);

      const goldGlow = ctx.createRadialGradient(
        width * 0.28 - smoothX * 55,
        height * 0.42 - smoothY * 35,
        20,
        width * 0.3,
        height * 0.44,
        Math.max(width, height) * 0.48
      );
      goldGlow.addColorStop(0, "rgba(212, 175, 55, 0.11)");
      goldGlow.addColorStop(0.55, "rgba(212, 175, 55, 0.03)");
      goldGlow.addColorStop(1, "rgba(10, 13, 12, 0)");
      ctx.fillStyle = goldGlow;
      ctx.fillRect(0, 0, width, height);

      smoothX += (pointerX - smoothX) * 0.05;
      smoothY += (pointerY - smoothY) * 0.05;

      const focal = 540;
      const cx = width * 0.5;
      const cy = height * 0.46;
      const rotY = smoothX * 0.25 + orbitAngle * 0.35;
      const rotX = -smoothY * 0.18;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      // 3D perspective optical aperture ring + depth plane
      const ringRadius = Math.min(width, height) * 0.34;
      ctx.save();
      ctx.strokeStyle = "rgba(212, 175, 55, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let step = 0; step <= 48; step++) {
        const theta = (step / 48) * Math.PI * 2;
        const rx0 = Math.cos(theta) * ringRadius;
        const rz0 = Math.sin(theta) * ringRadius;
        const ry0 = Math.sin(theta * 2 + orbitAngle) * 24;
        const rx = rx0 * cosY - rz0 * sinY;
        const rz = rx0 * sinY + rz0 * cosY + 340;
        const ry = ry0 * cosX - (rz - 340) * sinX;
        const fz = Math.max(120, ry0 * sinX + (rz - 340) * cosX + 340);
        const s = focal / fz;
        const px = cx + rx * s;
        const py = cy + ry * s;
        if (step === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();

      const projected: Array<{ sx: number; sy: number; scale: number; gold: boolean }> = [];

      for (const node of nodes) {
        if (animate) {
          node.x += node.vx;
          node.y += node.vy;
          node.z += node.vz;
          if (node.x > 490 || node.x < -490) node.vx *= -1;
          if (node.y > 300 || node.y < -300) node.vy *= -1;
          if (node.z > 600 || node.z < 110) node.vz *= -1;
        }

        const rx = node.x * cosY - (node.z - 340) * sinY;
        const rz = node.x * sinY + (node.z - 340) * cosY + 340;
        const ry = node.y * cosX - (rz - 340) * sinX;
        const fz = Math.max(90, node.y * sinX + (rz - 340) * cosX + 340);

        const scale = focal / fz;
        projected.push({
          sx: cx + rx * scale,
          sy: cy + ry * scale,
          scale,
          gold: node.gold,
        });
      }

      for (let i = 0; i < projected.length; i++) {
        const a = projected[i];
        for (let j = i + 1; j < projected.length; j++) {
          const b = projected[j];
          const dist = Math.hypot(a.sx - b.sx, a.sy - b.sy);
          if (dist < 155) {
            const alpha = (1 - dist / 155) * 0.24;
            ctx.strokeStyle =
              a.gold || b.gold
                ? `rgba(212, 175, 55, ${alpha})`
                : `rgba(16, 185, 129, ${alpha * 0.9})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(a.sx, a.sy);
            ctx.lineTo(b.sx, b.sy);
            ctx.stroke();
          }
        }
      }

      for (const p of projected) {
        const radius = Math.max(1.3, Math.min(3.3, p.scale * 1.65));
        ctx.fillStyle = p.gold
          ? "rgba(212, 175, 55, 0.9)"
          : "rgba(16, 185, 129, 0.72)";
        ctx.beginPath();
        ctx.arc(p.sx, p.sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function tick() {
      if (document.hidden) return;
      drawFrame(true);
      rafId = window.requestAnimationFrame(tick);
    }

    function handleVisibility() {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
      } else if (!prefersReducedMotion) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function handlePointerMove(e: PointerEvent) {
      pointerX = (e.clientX / Math.max(1, width) - 0.5) * 2;
      pointerY = (e.clientY / Math.max(1, height) - 0.5) * 2;
    }

    resize();
    drawFrame(false);

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("visibilitychange", handleVisibility);

    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 opacity-95"
    />
  );
}
