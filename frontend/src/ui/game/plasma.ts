// Coordinates are CSS pixels relative to the arena. Only active projectiles and sparks
// are redrawn. Gameplay and grading never wait for an animation to finish.
type Point = { x: number; y: number };
type Bolt = { from: Point; to: Point; age: number; duration: number; miss: boolean; finish: boolean };
type Spark = Point & { vx: number; vy: number; age: number; life: number; color: string; width: number };
type Ring = Point & { age: number; radius: number; color: string };

export function createPlasma(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  const bolts: Bolt[] = [];
  const sparks: Spark[] = [];
  const rings: Ring[] = [];
  let width = 0;
  let height = 0;
  let dirty = false;
  function burst(at: Point, count: number, power: number, palette: string[]) {
    for (let i = 0; i < count; i++) {
      const angle = ((i + Math.random()) * Math.PI * 2) / count;
      const speed = (0.18 + Math.random()) * power;
      sparks.push({
        ...at,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.2 + Math.random() * 0.54,
        color: palette[i % palette.length] ?? "white",
        width: 1 + Math.random() * 2,
      });
    }
  }
  function fire(from: Point, to: Point, miss: boolean, finish: boolean) {
    if (!ctx) return;
    bolts.push({
      from,
      to,
      age: 0,
      duration: Math.max(0.12, Math.min(0.24, Math.hypot(to.x - from.x, to.y - from.y) / 2000)),
      miss,
      finish,
    });
    burst(from, 8, 105, ["#b7ffff", "#49baff"]);
  }
  function clear() {
    bolts.length = sparks.length = rings.length = 0;
    ctx?.clearRect(0, 0, width, height);
    dirty = false;
  }
  function frame(dt: number) {
    if (!ctx || (!dirty && !bolts.length && !sparks.length && !rings.length)) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (width !== w || height !== h) {
      width = w;
      height = h;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      if (!b) continue;
      b.age += dt;
      const p = Math.min(1, b.age / b.duration),
        tail = Math.max(0, p - 0.24);
      const dx = b.to.x - b.from.x,
        dy = b.to.y - b.from.y;
      const x = b.from.x + dx * p,
        y = b.from.y + dy * p;
      ctx.beginPath();
      ctx.moveTo(b.from.x + dx * tail, b.from.y + dy * tail);
      ctx.lineTo(x, y);
      ctx.strokeStyle = b.miss ? "#ff8332" : "#00acff";
      ctx.globalAlpha = 0.23;
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#ecffff";
      ctx.lineWidth = 1.9;
      ctx.stroke();
      if (p === 1) {
        const palette = b.miss
          ? ["#ff944b", "#ffe1b3"]
          : b.finish
            ? ["#fff2bc", "#ff9741", "#62ddff"]
            : ["#abffff", "#2bbcff", "#fbffff"];
        burst(b.to, b.finish ? 68 : b.miss ? 12 : 24, b.finish ? 245 : 130, palette);
        rings.push({ ...b.to, age: 0, radius: b.finish ? 72 : 22, color: palette[0] ?? "#aff" });
        bolts.splice(i, 1);
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      if (!s) continue;
      s.age += dt;
      if (s.age >= s.life) {
        sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.globalAlpha = 1 - s.age / s.life;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.x - s.vx * 0.045, s.y - s.vy * 0.045);
      ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      if (!r) continue;
      r.age += dt;
      if (r.age > 0.32) {
        rings.splice(i, 1);
        continue;
      }
      const p = r.age / 0.32;
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 2 * (1 - p) + 0.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, 2 + r.radius * p, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    dirty = !!(bolts.length || sparks.length || rings.length);
  }
  return { fire, frame, clear };
}
