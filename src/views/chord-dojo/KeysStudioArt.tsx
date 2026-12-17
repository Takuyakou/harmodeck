import "./keysStudio.css";

/** The same sleeve/profile as the R6 practice mastheads, drawn as decoration without taking an action. */
export function KeysStudioCover({ family }: { readonly family: "dojo"|"drill"|"lab"|"guide"|"ear"|"master"|"voicing" }) {
  return <svg className="keys-studio-cover" data-family={family} viewBox="0 0 54 36" aria-hidden="true" focusable="false">
    <circle className="keys-studio-vinyl" cx="35" cy="18" r="17" />
    {[5, 8, 11, 14].map(r => <circle className="keys-studio-groove" key={r} cx="35" cy="18" r={r} />)}
    <path className="keys-studio-sleeve" d="M0 0h35v36H0z" />
    <path className="keys-studio-cover-ink" d="M3 26c1-8 11-11 16-4s12 3 13-3v12H3zM3 4h13v2H3zm0 4h9v1H3z" />
    <circle className="keys-studio-cover-light" cx="22" cy="18" r="6" />
    {family === "ear" || family === "lab" ? <path className="keys-studio-cover-detail" d="M5 15v4m4-7v6m4-8v6m4-4v3"/> : null}
  </svg>;
}

/** Decorative pitch fingerprint of revealed target notes. Never pass concealed notes to this component. */
export function KeysMiniRoll({ pitches, beats = 4, range }: { readonly pitches: readonly number[]; readonly beats?: number; readonly range?: readonly [number, number] }) {
  const notes = [...new Set(pitches)];
  if (notes.length === 0) return null;
  const grid = Math.max(1, Math.min(8, Math.ceil(beats)));
  const min = Math.min(range?.[0] ?? 36, ...notes), max = Math.max(min + 1, range?.[1] ?? 84, ...notes);
  return <svg className="keys-mini-roll" data-testid="keys-mini-roll" viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    {Array.from({ length: grid + 1 }, (_, i) => <line key={i} x1={i * 100 / grid} x2={i * 100 / grid} y1={0} y2={40} className="keys-roll-guide" />)}
    {notes.map(note => <line key={note} x1={0} x2={100} y1={36 - (note - min) * 32 / (max - min)}
      y2={36 - (note - min) * 32 / (max - min)} className="keys-roll-note" />)}
  </svg>;
}
