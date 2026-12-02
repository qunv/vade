import { useLayoutEffect, useRef } from "react";
import styles from "./Flight.module.css";

function drawSpace(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.fillStyle = "#242728";
  ctx.fillRect(0, 0, width, height);
  const haze = ctx.createRadialGradient(width * 0.72, height * 0.42, 0, width * 0.72, height * 0.42, width * 0.52);
  haze.addColorStop(0, "#444c52");
  haze.addColorStop(0.45, "#303639");
  haze.addColorStop(1, "#242728");
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, width, height);
  const radius = Math.min(width * 0.09, height * 0.22);
  ctx.save();
  ctx.translate(width * 0.81, height * 0.34);
  ctx.rotate(-0.28);
  ctx.globalAlpha = 0.35;
  function ring(from: number, to: number) {
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = ["#8989a480", "#67748880", "#c4aca56e"][i % 3] ?? "#768094";
      ctx.lineWidth = radius * 0.018;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * (1.32 + i * 0.037), radius * (0.23 + i * 0.008), 0, from, to);
      ctx.stroke();
    }
  }
  ring(Math.PI, Math.PI * 2);
  const surface = ctx.createRadialGradient(-radius * 0.63, -radius * 0.6, radius * 0.08, 0, 0, radius * 1.15);
  surface.addColorStop(0, "#b1a5a9");
  surface.addColorStop(0.25, "#847e97");
  surface.addColorStop(0.53, "#41465e");
  surface.addColorStop(0.78, "#22293f");
  surface.addColorStop(1, "#131a30");
  ctx.fillStyle = surface;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 16; i++) {
    const y = radius * (i / 8 - 1);
    ctx.lineWidth = 1 + (i % 3);
    ctx.strokeStyle = i % 2 ? "#c2b0b514" : "#0c10241a";
    ctx.beginPath();
    ctx.ellipse(0, y, radius * 1.2, radius * 0.18, 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();
  ring(0, Math.PI);
  ctx.restore();
}

function drawStars(ctx: CanvasRenderingContext2D, width: number, tileHeight: number, layer: number) {
  let seed = layer * 3989;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const count = Math.ceil((width * tileHeight) / (layer === 1 ? 4000 : 10000));
  for (let i = 0; i < count; i++) {
    const x = rand() * width;
    const y = rand() * tileHeight;
    const size = 0.5 + rand() * (layer === 1 ? 0.9 : 1.45);
    ctx.fillStyle = i % 7 === 0 ? "#ffd9bb" : i % 3 === 0 ? "#a0daeb" : "#d8ddfa";
    ctx.globalAlpha = 0.28 + rand() * 0.69;
    for (const offset of [0, tileHeight]) {
      ctx.fillRect(x, y + offset, size, size);
      if (size > 1.72) {
        ctx.fillRect(x + size * 0.37, y + offset - size, size * 0.3, size * 3);
        ctx.fillRect(x - size, y + offset + size * 0.37, size * 3, size * 0.3);
      }
    }
  }
  ctx.globalAlpha = 1;
}

export function FlightScenery({ preview = false }: { preview?: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      Array.from(element.children).forEach((child) => {
        const canvas = child as HTMLCanvasElement;
        const layer = Number(canvas.dataset.stars ?? 0);
        const scale = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale) * (layer ? 2 : 1);
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.scale(scale, scale);
        if (layer) drawStars(ctx, width, height, layer);
        else drawSpace(ctx, width, height);
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={root} className={styles.scenery} aria-hidden="true">
      {preview && <canvas />}
      <canvas data-stars="1" />
      <canvas data-stars="2" />
    </div>
  );
}

// Original silhouettes. Both halves share the same plating and engine geometry.
export function Spacecraft({ enemy = false, variant = 0 }: { enemy?: boolean; variant?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.clearRect(0, 0, 192, 192);
    ctx.scale(2, 2);
    ctx.translate(48, 0);
    function panel(path: string, fill: string) {
      if (!ctx) return;
      ctx.fillStyle = fill;
      ctx.fill(new Path2D(path));
    }
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      if (enemy) {
        const wide = variant % 2 === 0;
        panel(
          wide
            ? "M0 30L16 25 24 17 42 23 46 43 35 37 28 53 12 54 6 67 0 72Z"
            : "M0 20L13 29 20 44 29 15 36 12 39 52 24 64 12 53 0 79Z",
          "#687994",
        );
        panel(wide ? "M9 34L22 30 26 21 40 25 28 42 11 48Z" : "M11 36L21 47 32 21 34 49 19 57Z", "#aea4b1");
        panel("M0 30L13 36 16 49 7 62 0 66Z", "#283347");
        panel("M3 49L16 43 13 49 4 53Z", "#ffab64");
        panel("M2 51L12 47 9 50 2 53Z", "#fff5c8");
      } else {
        panel("M0 3L7 18 10 40 25 54 31 36 35 39 36 61 44 71 44 79 25 71 23 78 9 72 0 84Z", "#778eab");
        panel("M0 4L5 20 6 43 13 57 8 72 0 76Z", "#e3edf7");
        panel("M8 39L22 54 43 71 26 66 10 55Z", "#d5e4ef");
        panel("M13 55L40 74 25 70 13 66Z", "#425777");
        panel("M30 40L33 39 34 58 30 54Z", "#6be9fe");
        panel("M11 65L22 69 21 80 12 80Z", "#28394d");
        panel("M12 77L21 77 20 81 13 81Z", "#a5faff");
        panel("M0 26L4 33 5 45 0 51Z", "#2fc8e5");
        panel("M0 29L2 34 2 43 0 46Z", "#acfaff");
      }
      ctx.restore();
    }
    ctx.restore();
  }, [enemy, variant]);
  return (
    <span className={enemy ? styles.hostile : styles.airframe} aria-hidden="true">
      {!enemy && <i className={styles.exhaust} />}
      <canvas ref={ref} width={192} height={192} />
    </span>
  );
}
