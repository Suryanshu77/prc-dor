import { useEffect, useRef, useState } from "react";

const SPAWN_WINDOW_MS = 3000;
const HARD_STOP_MS = 10500;
const MAX_SPARKS = 900;
const TAU = Math.PI * 2;
const ROCKET_GRAVITY = 1000;

type RGB = [number, number, number];

interface Swatch {
  core: RGB;
  glow: RGB;
}

const PALETTE: Swatch[] = [
  { core: [255, 215, 0], glow: [255, 246, 194] },
  { core: [65, 182, 255], glow: [223, 244, 255] },
  { core: [155, 92, 255], glow: [236, 222, 255] },
  { core: [255, 61, 200], glow: [255, 222, 246] },
  { core: [255, 77, 79], glow: [255, 218, 218] },
  { core: [233, 238, 250], glow: [255, 255, 255] },
  { core: [59, 232, 160], glow: [217, 255, 239] },
];

const rgba = (c: RGB, a: number) => `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;

function pickSwatch(): Swatch {
  if (Math.random() < 0.1) return PALETTE[6];
  return PALETTE[Math.floor(Math.random() * 6)];
}

function pickDifferent(base: Swatch): Swatch {
  for (let i = 0; i < 6; i++) {
    const s = pickSwatch();
    if (s !== base) return s;
  }
  return PALETTE[(PALETTE.indexOf(base) + 3) % PALETTE.length];
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  swatch: Swatch;
  size: number;
  life: number;
  maxLife: number;
  drag: number;
  grav: number;
  flicker: boolean;
  trail: number[];
  trailLen: number;
}

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetY: number;
  swatch: Swatch;
  trail: number[];
}

interface Flash {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: RGB;
}

interface SparkOpts {
  swatch: Swatch;
  angle: number;
  speed: number;
  life: number;
  size: number;
  grav: number;
  drag: number;
  trailLen: number;
  flicker?: boolean;
}

let hasPlayed = false;

export function TotyFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (hasPlayed) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    hasPlayed = true;
    setActive(true);
  }, []);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    const container = canvas?.parentElement;
    if (!canvas || !container) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let artScale = 1;
    let art: { x: number; y: number; w: number; h: number } | null = null;
    let raf = 0;
    let stopped = false;
    const startedAt = performance.now();
    let last = startedAt;
    let nextLaunchAt = 0;
    const rockets: Rocket[] = [];
    const sparks: Spark[] = [];
    const flashes: Flash[] = [];

    const measure = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return;
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
      const bw = Math.max(1, Math.round(rect.width * nextDpr));
      const bh = Math.max(1, Math.round(rect.height * nextDpr));
      const resized = canvas.width !== bw || canvas.height !== bh;
      if (resized) {
        canvas.width = bw;
        canvas.height = bh;
      }
      if (canvas.style.width !== `${rect.width}px`) {
        canvas.style.width = `${rect.width}px`;
      }
      if (canvas.style.height !== `${rect.height}px`) {
        canvas.style.height = `${rect.height}px`;
      }
      if (resized || dpr !== nextDpr) {
        dpr = nextDpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      width = rect.width;
      height = rect.height;

      const img = container.querySelector("img");
      const ir = img?.getBoundingClientRect();
      if (ir && ir.width >= 8 && ir.height >= 8) {
        const x = Math.max(0, ir.left - rect.left);
        const y = Math.max(0, ir.top - rect.top);
        art = {
          x,
          y,
          w: Math.min(ir.width, width - x),
          h: Math.min(ir.height, height - y),
        };
        artScale = Math.min(1.7, Math.max(0.5, art.h / 620));
        return;
      }
      art = null;
    };

    const pushTrail = (trail: number[], x: number, y: number, max: number) => {
      trail.push(x, y);
      const cap = max * 2;
      if (trail.length > cap) trail.splice(0, trail.length - cap);
    };

    const addSpark = (x: number, y: number, o: SparkOpts) => {
      sparks.push({
        x,
        y,
        vx: Math.cos(o.angle) * o.speed,
        vy: Math.sin(o.angle) * o.speed,
        swatch: o.swatch,
        size: o.size,
        life: 0,
        maxLife: o.life,
        drag: o.drag,
        grav: o.grav,
        flicker: o.flicker ?? false,
        trail: [x, y],
        trailLen: o.trailLen,
      });
    };

    const launchRocket = () => {
      if (!art) return;
      const x0 = art.x + art.w * (0.06 + Math.random() * 0.88);
      const y0 = art.y + art.h;
      let targetX = x0 + (Math.random() - 0.5) * art.w * 0.5;
      targetX = Math.min(
        art.x + art.w * 0.94,
        Math.max(art.x + art.w * 0.06, targetX),
      );
      const targetY = art.y + art.h * (0.1 + Math.random() * 0.55);
      const rise = Math.max(40, y0 - targetY);
      const vy = -Math.sqrt(2 * ROCKET_GRAVITY * rise);
      const flight = Math.abs(vy) / ROCKET_GRAVITY;
      rockets.push({
        x: x0,
        y: y0,
        vx: (targetX - x0) / flight,
        vy,
        targetY,
        swatch: pickSwatch(),
        trail: [],
      });
    };

    const explode = (x: number, y: number) => {
      if (!art) return;
      const base = 420 * artScale;
      const sw = pickSwatch();
      flashes.push({
        x,
        y,
        radius: 34 * artScale + 16,
        life: 0,
        maxLife: 0.17,
        color: [255, 255, 255],
      });
      flashes.push({
        x,
        y,
        radius: 100 * artScale + 30,
        life: 0,
        maxLife: 0.4,
        color: sw.core,
      });

      const roll = Math.random();

      if (roll < 0.26) {
        for (let i = 0; i < 58; i++) {
          addSpark(x, y, {
            swatch: sw,
            angle: Math.random() * TAU,
            speed: base * (0.58 + 0.6 * Math.pow(Math.random(), 0.7)),
            life: 1.5 + Math.random() * 0.7,
            size: 1.5 + Math.random() * 1.5,
            grav: 420,
            drag: 1.1,
            trailLen: 6,
          });
        }
      } else if (roll < 0.48) {
        for (let i = 0; i < 52; i++) {
          addSpark(x, y, {
            swatch: sw,
            angle: Math.random() * TAU,
            speed: base * (0.7 + 0.5 * Math.random()),
            life: 1.9 + Math.random() * 0.9,
            size: 1.4 + Math.random() * 1.4,
            grav: 400,
            drag: 1,
            trailLen: 11,
          });
        }
      } else if (roll < 0.64) {
        for (let i = 0; i < 50; i++) {
          addSpark(x, y, {
            swatch: sw,
            angle: (i / 50) * TAU + (Math.random() - 0.5) * 0.07,
            speed: base * (0.95 + Math.random() * 0.12),
            life: 1.6 + Math.random() * 0.6,
            size: 1.5 + Math.random() * 1.3,
            grav: 380,
            drag: 1,
            trailLen: 5,
          });
        }
      } else if (roll < 0.78) {
        const willow = Math.random() < 0.7 ? PALETTE[0] : PALETTE[5];
        for (let i = 0; i < 40; i++) {
          addSpark(x, y, {
            swatch: willow,
            angle: Math.random() * TAU,
            speed: base * (0.38 + 0.32 * Math.random()),
            life: 2.6 + Math.random() * 0.9,
            size: 1.6 + Math.random() * 1.2,
            grav: 850,
            drag: 0.5,
            trailLen: 14,
          });
        }
      } else if (roll < 0.92) {
        const sw2 = pickDifferent(sw);
        for (let i = 0; i < 36; i++) {
          addSpark(x, y, {
            swatch: sw,
            angle: Math.random() * TAU,
            speed: base * (0.85 + 0.3 * Math.random()),
            life: 1.5 + Math.random() * 0.6,
            size: 1.5 + Math.random() * 1.4,
            grav: 420,
            drag: 1.05,
            trailLen: 7,
          });
        }
        for (let i = 0; i < 26; i++) {
          addSpark(x, y, {
            swatch: sw2,
            angle: Math.random() * TAU,
            speed: base * (0.38 + 0.22 * Math.random()),
            life: 1.3 + Math.random() * 0.6,
            size: 1.4 + Math.random() * 1.2,
            grav: 320,
            drag: 1.2,
            trailLen: 6,
          });
        }
      } else {
        for (let i = 0; i < 44; i++) {
          addSpark(x, y, {
            swatch: sw,
            angle: Math.random() * TAU,
            speed: base * (0.5 + 0.5 * Math.random()),
            life: 0.85 + Math.random() * 0.5,
            size: 1.5 + Math.random() * 1.4,
            grav: 380,
            drag: 1.5,
            trailLen: 3,
            flicker: true,
          });
        }
      }

      if (sparks.length > MAX_SPARKS) {
        sparks.splice(0, sparks.length - MAX_SPARKS);
      }
    };

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";

      for (const f of flashes) {
        const t = f.life / f.maxLife;
        const a = (1 - t) * (1 - t);
        const rad = f.radius * (0.35 + 0.75 * t);
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
        grad.addColorStop(0, rgba([255, 255, 255], a));
        grad.addColorStop(0.35, rgba(f.color, a * 0.65));
        grad.addColorStop(1, rgba(f.color, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, rad, 0, TAU);
        ctx.fill();
      }

      for (const r of rockets) {
        const segs = r.trail.length / 2 - 1;
        for (let i = 0; i < segs; i++) {
          const t = i / segs;
          ctx.strokeStyle = rgba(r.swatch.glow, 0.15 + 0.6 * t);
          ctx.lineWidth = 1 + 2.2 * t;
          ctx.beginPath();
          ctx.moveTo(r.trail[i * 2], r.trail[i * 2 + 1]);
          ctx.lineTo(r.trail[i * 2 + 2], r.trail[i * 2 + 3]);
          ctx.stroke();
        }
        ctx.fillStyle = rgba(r.swatch.core, 0.35);
        ctx.beginPath();
        ctx.arc(r.x, r.y, 6, 0, TAU);
        ctx.fill();
        ctx.fillStyle = rgba(r.swatch.glow, 0.95);
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.4, 0, TAU);
        ctx.fill();
      }

      for (const s of sparks) {
        const t = s.life / s.maxLife;
        let a = Math.pow(1 - t, 1.5);
        if (s.flicker) a *= Math.random() < 0.5 ? 0.3 : 1;
        else if (t > 0.72) a *= 0.55 + 0.45 * Math.random();
        if (a <= 0.01) continue;

        if (s.trail.length >= 4) {
          ctx.strokeStyle = rgba(s.swatch.core, a * 0.45);
          ctx.lineWidth = s.size * 0.9;
          ctx.beginPath();
          ctx.moveTo(s.trail[0], s.trail[1]);
          for (let i = 2; i < s.trail.length; i += 2) {
            ctx.lineTo(s.trail[i], s.trail[i + 1]);
          }
          ctx.lineTo(s.x, s.y);
          ctx.stroke();
        }

        ctx.fillStyle = rgba(s.swatch.core, a * 0.32);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size * 2.1, 0, TAU);
        ctx.fill();

        ctx.fillStyle = rgba(s.swatch.glow, a);
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, TAU);
        ctx.fill();
      }
    };

    const stop = () => {
      stopped = true;
      cancelAnimationFrame(raf);
      rockets.length = 0;
      sparks.length = 0;
      flashes.length = 0;
      ctx.clearRect(0, 0, width, height);
      setActive(false);
    };

    const frame = (now: number) => {
      if (stopped) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - startedAt;

      if (!art) measure();

      if (elapsed < SPAWN_WINDOW_MS && art && elapsed >= nextLaunchAt) {
        const volleys = Math.random() < 0.3 ? 2 : 1;
        for (let i = 0; i < volleys; i++) launchRocket();
        nextLaunchAt = elapsed + 240 + Math.random() * 320;
      }

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy += ROCKET_GRAVITY * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        pushTrail(r.trail, r.x, r.y, 16);
        if (r.vy >= 0 || r.y <= r.targetY) {
          rockets.splice(i, 1);
          explode(r.x, r.y);
        }
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        s.vy += s.grav * dt;
        const d = Math.exp(-s.drag * dt);
        s.vx *= d;
        s.vy *= d;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        pushTrail(s.trail, s.x, s.y, s.trailLen);
      }

      for (let i = flashes.length - 1; i >= 0; i--) {
        const f = flashes[i];
        f.life += dt;
        if (f.life >= f.maxLife) flashes.splice(i, 1);
      }

      draw();

      const idle =
        elapsed > SPAWN_WINDOW_MS &&
        rockets.length === 0 &&
        sparks.length === 0 &&
        flashes.length === 0;
      if (idle || elapsed > HARD_STOP_MS) stop();
    };

    measure();
    const ro = new ResizeObserver(() => measure());
    ro.observe(container);
    const img = container.querySelector("img");
    if (img) {
      ro.observe(img);
      img.addEventListener("load", measure);
    }
    raf = requestAnimationFrame(frame);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      img?.removeEventListener("load", measure);
      rockets.length = 0;
      sparks.length = 0;
      flashes.length = 0;
      ctx.clearRect(0, 0, width, height);
    };
  }, [active]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-30"
    />
  );
}
