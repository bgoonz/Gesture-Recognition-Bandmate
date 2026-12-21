import { useEffect, useRef } from "react";
import { HAND_CONNECTIONS, type Feature } from "../core/signs/types";

/** A small drawing of a hand shape from one training sample (no photo is ever stored). */
export function HandSkeleton({ feature, size = 128 }: { feature: Feature; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    const W = size;
    ctx.clearRect(0, 0, W, W);
    const pts: [number, number][] = [];
    for (let i = 0; i < 21; i++) pts.push([-feature[i * 3], feature[i * 3 + 1]]); // mirror to the performer's view
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const sc = (W - 20) / Math.max(maxX - minX, maxY - minY, 0.01);
    const ox = (W - (maxX - minX) * sc) / 2;
    const oy = (W - (maxY - minY) * sc) / 2;
    const P = (p: [number, number]) => [ox + (p[0] - minX) * sc, oy + (p[1] - minY) * sc];
    ctx.strokeStyle = "#7cc4ff";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    for (const [a, b] of HAND_CONNECTIONS) {
      const [ax, ay] = P(pts[a]);
      const [bx, by] = P(pts[b]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.fillStyle = "#6fdc8c";
    for (const p of pts) {
      const [x, y] = P(p);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [feature, size]);
  return <canvas ref={ref} width={size} height={size} />;
}
