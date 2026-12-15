export interface Ring {
  /** 0..1 */
  value: number;
  color: string;
}

// The innermost ring's inner edge leaves a hole of about 84px, sized so the centre label fits without touching it.
const SIZE = 160;
const STROKE = 10;
const GAP = 4;

/** Concentric progress rings (outermost first), with a label in the middle. */
export function Rings({ rings, value, caption }: { rings: Ring[]; value: string; caption: string }) {
  const c = SIZE / 2;
  return (
    <div class="rings" role="img" aria-label={`${value} ${caption}`}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`}>
        {rings.map((ring, i) => {
          const r = c - STROKE / 2 - i * (STROKE + GAP);
          const len = 2 * Math.PI * r;
          const v = Math.min(1, Math.max(0, ring.value));
          return (
            <g key={i}>
              <circle class="rings-track" cx={c} cy={c} r={r} fill="none" stroke-width={STROKE} />
              {v > 0 && (
                <circle
                  cx={c} cy={c} r={r} fill="none" stroke={ring.color} stroke-width={STROKE} stroke-linecap="round"
                  stroke-dasharray={`${v * len} ${len}`}
                />
              )}
            </g>
          );
        })}
      </svg>
      <div class="rings-label">
        <b>{value}</b>
        <small>{caption}</small>
      </div>
    </div>
  );
}
