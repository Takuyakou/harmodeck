import { useLayoutEffect, useRef } from "react";

type VinylNote = { chord: number; pitch: number; y: number };

// The arm and the start of each revolution must share the same contact point.
const tip = { x: 31.6, y: 33.7 };
const needleAngle = Math.atan2(tip.y - 60, tip.x - 60) * 180 / Math.PI;

function point(radius: number, degrees: number) {
  const a = degrees * Math.PI / 180;
  return `${(60 + radius * Math.cos(a)).toFixed(3)},${(60 + radius * Math.sin(a)).toFixed(3)}`;
}

/** Presents the same current chord and resolved pitches as the horizontal roll, without another transport. */
export function VinylFace({ activeChord, chordCount, notes, side, tempo, musicalKey, date, transport }: {
  activeChord: number;
  chordCount: number;
  notes?: readonly VinylNote[];
  side?: string;
  tempo?: number;
  musicalKey?: string;
  date?: string;
  transport?: {
    playing: boolean;
    parkedBeat?: number;
    readBeatMs: () => number;
    origin: number;
    meter: number;
    spans: readonly { start: number; end: number }[];
  };
}) {
  const grooves = useRef<SVGGElement>(null);
  const counter = useRef<SVGTextElement>(null);
  const { playing, parkedBeat, readBeatMs, origin = 0, meter = 4, spans } = transport ?? {};
  const first = spans?.[0]?.start ?? 0;
  const length = Math.max(0.0001, (spans?.[spans.length - 1]?.end ?? chordCount) - first);
  const degreesPerBeat = 360 / length;
  useLayoutEffect(() => {
    const wax = grooves.current;
    const label = counter.current;
    if (!wax || !label) return;
    if (!playing && parkedBeat === undefined) {
      wax.removeAttribute("transform");
      label.textContent = date ?? "";
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const trace = wax.querySelector<SVGGElement>(".lv-home-vinyl-trace");
    const sweep = wax.querySelector<SVGGElement>(".lv-home-vinyl-sweep");
    const sector = spans?.[activeChord];
    const draw = () => {
      // Use the audible beat clock, including tempo changes and cues. Keep the print and arm stationary.
      const beat = playing && readBeatMs ? readBeatMs() / 1000 : parkedBeat;
      if (beat === undefined || beat < 0) {
        wax.removeAttribute("transform");
        label.textContent = date ?? "";
        return;
      }
      const position = origin + beat;
      // Travel from the leading end of the groove to the needle. The audio
      // clock, not an independent CSS timer, also handles pause, seek and BPM.
      if (trace && sector && !reduced?.matches) {
        const progress = (position - sector.start) / Math.max(.0001, sector.end - sector.start);
        trace.style.strokeDashoffset = String(Math.min(1, Math.max(0, progress)) - 1);
        // The brief leading sweep and the slower played trace share one transport.
        // Never restart a CSS animation when the user pauses or clicks repeatedly.
        if (sweep) {
          const elapsed = (position - sector.start) * 60_000 / (tempo || 120);
          const duration = Math.min(260, (sector.end - sector.start) * 60_000 / (tempo || 120));
          const fraction = Math.min(1, Math.max(0, elapsed / Math.max(1, duration)));
          sweep.style.strokeDashoffset = String(-.78 * (1 - fraction) ** 2);
          sweep.style.opacity = String(elapsed < 0 ? 0 : .92 * (1 - fraction ** 3));
        }
      }
      const bar = Math.floor(position / meter);
      const stamp = [bar + 1, Math.floor(position % meter) + 1].map(n => String(n).padStart(2, "0")).join(" · ");
      if (label.textContent !== stamp) label.textContent = stamp;
      if (reduced?.matches) wax.removeAttribute("transform");
      else {
        // Clockwise. The page starts at the needle, even on pickups and short final pages.
        wax.setAttribute("transform", "rotate(" + ((position - first) * degreesPerBeat) + " 60 60)");
      }
    };
    const tick = () => {
      draw();
      if (playing) frame = requestAnimationFrame(tick);
    };
    tick();
    reduced?.addEventListener("change", draw);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      reduced?.removeEventListener("change", draw);
    };
  }, [playing, parkedBeat, readBeatMs, origin, meter, first, degreesPerBeat, date, activeChord, spans, tempo]);

  const sectors = Array.from({ length: chordCount }, (_, chord) => {
    const span = spans?.[chord];
    const start = (span?.start ?? chord) - first;
    const end = (span?.end ?? chord + 1) - first;
    return { angle: needleAngle - start * degreesPerBeat, width: (end - start) * degreesPerBeat };
  });
  const lit = sectors[activeChord];
  const highlighted = activeChord >= 0 ? activeChord : side ? 0 : -1;
  const radii = notes?.map(({ chord, pitch, y }) => ({ chord, pitch, radius: 25 + (1 - y) * 32 })) ?? [];
  const litPaths = lit && lit.width > 0 && (playing || parkedBeat !== undefined)
    ? radii.filter(n => n.chord === activeChord).map(({ pitch, radius }) => {
      const width = Math.min(lit.width, 359.98);
      return <path key={pitch} pathLength={1}
        d={`M${point(radius, lit.angle - width)} A${radius},${radius} 0 ${width > 180 ? 1 : 0} 1 ${point(radius, lit.angle)}`} />;
    }) : null;
  return (
    <svg aria-hidden="true" focusable="false" className="lv-home-vinyl-face" viewBox="0 0 120 120">
      <circle className="lv-home-vinyl-disc" cx="60" cy="60" r="59.7" />
      {Array.from({ length: 50 }, (_, index) => (
        <circle className="lv-home-vinyl-ring" key={index} cx="60" cy="60" r={22.2 + index * .746} />
      ))}
      <g ref={grooves} className="lv-home-vinyl-wax">
        {sectors.map(({ angle }, chord) => (
          <path className="lv-home-vinyl-seam" key={chord} d={`M${point(21, angle)}L${point(59.2, angle)}`} />
        ))}
        {radii.map(({ chord, pitch, radius }) => {
          const { angle, width } = sectors[chord]!;
          if (width <= 0) return null;
          const underNeedle = chord === activeChord && (playing || parkedBeat !== undefined);
          // SVG needs distinct endpoints even when the only chord fills a whole turn.
          const inset = underNeedle ? (width >= 360 ? .01 : 0) : Math.min(4.8, width * .09);
          const start = angle - width + inset;
          const end = angle - inset;
          return <path className="lv-home-vinyl-groove" data-vinyl-chord={chord} data-pitch={pitch} data-current={chord === highlighted || undefined} key={`${chord}:${pitch}`}
            d={`M${point(radius, start)} A${radius},${radius} 0 ${width - 2 * inset > 180 ? 1 : 0} 1 ${point(radius, end)}`} />;
        })}
        {litPaths && (
          <>
            <g className="lv-home-vinyl-sweep" strokeDasharray="1 1" opacity="0">
              {litPaths}
            </g>
            <g className="lv-home-vinyl-trace" strokeDasharray="1 1" strokeDashoffset="-1">
              {litPaths}
            </g>
          </>
        )}
      </g>
      {activeChord >= 0 && (playing || parkedBeat !== undefined) ? (
        <path className="lv-home-vinyl-playhead" d={`M${point(23, needleAngle)}L${point(58, needleAngle)}`} />
      ) : null}
      <circle className="lv-home-vinyl-label" cx="60" cy="60" r="18.75" />
      <circle className="lv-home-vinyl-label-line" cx="60" cy="60" r="17.3" />
      <g className="lv-home-vinyl-print" textAnchor="middle">
        <text className="lv-home-vinyl-brand" x="60" y="51.45">HarmoDeck</text>
        <text x="60" y="56.2">{side ? `SIDE ${side}` : "FIRST PRESS"}</text>
        <text x="60" y="66.7">{[musicalKey, tempo ? `${tempo} BPM` : null].filter(Boolean).join(" · ")}</text>
        <text ref={counter} className="lv-home-vinyl-date" x="60" y="72.05" />
      </g>
      <circle className="lv-home-vinyl-hole" cx="60" cy="60" r="1.33" />
      {side ? <g className="lv-home-vinyl-arm" data-set={activeChord >= 0 ? "true" : undefined}>
        <path d={`M77.2 16.5L76.9 23.4L${tip.x} ${tip.y}`} />
        <circle cx="76.9" cy="23.4" r="1.7" />
        <rect x={tip.x - 4.15} y={tip.y - 2} width="8.3" height="4" rx=".3" transform={`rotate(-14 ${tip.x} ${tip.y})`} />
      </g> : null}
    </svg>
  );
}
