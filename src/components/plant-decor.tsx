// Planta decorativa (hojas verdes). Se posiciona de forma absoluta; el padre debe ser `relative`.
const LEAVES: [number, number, number, number, number, string][] = [
  [12.6, 19.6, 36.4, 16.744, 28, "#A8DDBE"],
  [51, 37.1, 33.32, 15.327, -28, "#7CC59E"],
  [18.76, 54.6, 30.24, 13.91, 28, "#BFE6CF"],
  [51, 72.1, 27.16, 12.494, -28, "#5FAF86"],
  [24.92, 89.6, 24.08, 11.077, 28, "#A8DDBE"],
  [51, 107.1, 21, 9.66, -28, "#7CC59E"],
];

export function Plant({ w, rotate, flip = false, className = "" }: { w: number; rotate: number; flip?: boolean; className?: string }) {
  const h = (w * 140) / 98;
  const sx = w / 98;
  return (
    <div
      aria-hidden
      className={`absolute pointer-events-none ${className}`}
      style={{ width: w, height: h, transform: `rotate(${rotate}deg)${flip ? " scaleX(-1)" : ""}`, transformOrigin: "top left" }}
    >
      <div className="absolute bg-[#5FAF86] rounded-sm" style={{ left: 47.5 * sx, top: 16.8 * sx, width: 3 * sx, height: 123.2 * sx }} />
      {LEAVES.map(([l, t, lw, lh, rot, color], i) => (
        <div key={i} className="absolute rounded-[50%]" style={{ left: l * sx, top: t * sx, width: lw * sx, height: lh * sx, backgroundColor: color, transform: `rotate(${rot}deg)`, transformOrigin: "top left" }} />
      ))}
      <div className="absolute rounded-[50%] bg-[#7CC59E]" style={{ left: 39.2 * sx, top: 0, width: 19.6 * sx, height: 28 * sx }} />
    </div>
  );
}
