import type { ReactNode } from "react";
import type { CellKey, MasterStore } from "../../domain/master251/model";
import { withCells } from "../../domain/master251/model";
import { masterProgressForRange } from "../../domain/master251/register";

/** P23-31b: the four pictures of the Chord Dojo home, drawn at the mock's own coordinates (130 × 150). */
const W = 130;
const H = 150;
const MONO = "inherit";
const MUTED = "var(--dojo-muted, #8496aa)";
const TEXT = "var(--lv-text, #eef3f9)";
const CHIP = "var(--dojo-raised, #172433)";
const DARK = "var(--dojo-border, #1f2f42)";
const ACCENT = "var(--dojo-accent, #42d8c6)";

export type DojoAlbum = "master" | "standard" | "ear" | "drill" | "guide" | "lab" | "today" | "flash" | "reading" | "saved";
const albums = {
  today: { title: "Daily Mix", color: "#a4bdb0", number: "D" },
  master: { title: "II V I", color: "#aabb97", number: "01" },
  standard: { title: "Standards", color: "#d98f75", number: "02" },
  ear: { title: "Ear Training", color: "#92b4a8", number: "03" },
  drill: { title: "Voicings", color: "#b1a4bd", number: "04" },
  guide: { title: "Studies", color: "#c9b4a7", number: "05" },
  lab: { title: "Harmony", color: "#d49eaf", number: "06" },
  flash: { title: "Flash Chords", color: "#eaa387", number: "07" },
  reading: { title: "Sight Reading", color: "#adc9ca", number: "08" },
  saved: { title: "My Progressions", color: "#c9bd94", number: "09" },
} as const;

const coverInk = "#342a30", coverIvory = "#f4eee3";

/** Local sleeve motifs from the adopted R6 album identities. No lesson, record, or grading data comes from the artwork. */
function JacketFace({ album, featured = false }: { readonly album: DojoAlbum; readonly featured?: boolean }) {
  const { title, color, number } = albums[album];
  const motif: Record<DojoAlbum, ReactNode> = {
    today: <g>
      <circle cx="39" cy="34" r="18" fill={coverIvory} />
      <circle cx="39" cy="34" r="12" fill="#d37d60" />
      <path d="M0 39 Q12 29 32 39 T64 39 V64 H0Z" fill={coverInk} />
      {[0,1,2,3,4].map(i => <path key={i} d={`M0 ${43+i*4}q13 -10 32 0t32 0`}
        fill="none" stroke={i === 2 ? "#d37d60" : coverIvory} strokeWidth="1.5" />)}
    </g>,
    master: [0, 1, 2].map(i => <path key={i} d={`M${7+17*i} ${49-4*i}v-16q0-8 12-12v12q-7 2-7 8v8z`} fill={i === 1 ? coverInk : coverIvory} />),
    standard: [0, 1, 2, 3, 4].map(i => <circle key={i} cx={9+11*i} cy={35+Math.sin(i*1.2)*7} r="11" fill={i % 2 === 0 ? coverIvory : coverInk} />),
    ear: Array.from({length:13}, (_, i) => <rect key={i} x={5+4.25*i} y={34-10*Math.abs(Math.sin(i*.68))} width="2.5" height={3+20*Math.abs(Math.sin(i*.68))} rx="1" fill={i % 3 === 0 ? coverIvory : coverInk} />),
    drill: Array.from({length:8}, (_, i) => <g key={i}><rect x={6+6.6*i} y={22+i%2*4} width="6" height="25" fill={coverIvory} /><rect x={10+6.6*i} y={22+i%2*4} width="3.4" height="13" fill={coverInk} /></g>),
    guide: Array.from({length:6}, (_, i) => <rect key={i} x={4+9.35*i} y={16+4.25*i} width="9.2" height="13.5" fill={i % 2 ? coverIvory : coverInk} />),
    lab: Array.from({length:11}, (_, i) => <path key={i} d={`M0 ${19+3.2*i}Q15 ${7+3.2*i} 32 ${22+3.2*i}t32 0`} fill="none" stroke={i % 2 ? coverInk : coverIvory} strokeWidth=".8" />),
    flash: [0, 1, 2, 3].map(i => <path key={i} d={`M${3+13*i} 56l8 -${26+4*i}h11L${14+13*i} 56Z`} fill={i % 2 ? coverIvory : coverInk} />),
    saved: [0, 1, 2].map(i => <rect key={i} x={9+9*i} y={20+7*i} width="28" height="28" rx="1.5" fill={i % 2 ? coverInk : coverIvory} />),
    reading: <g>
      {[0, 1, 2, 3, 4].map(i => <path key={i} d={`M2 ${27+i*6}H62`} stroke={coverInk} strokeWidth=".7" />)}
      {[0, 1, 2].map(i => <g key={i}><ellipse cx={12+18*i} cy={45-i*9} rx="6.4" ry="4.5" transform={`rotate(-18 ${12+18*i} ${45-i*9})`} fill={i === 1 ? coverIvory : coverInk} /><path d={`M${18+18*i} ${44-i*9}v-13`} stroke={coverInk} strokeWidth="1.5" /></g>)}
    </g>,
  };
  return <>
    <rect className="dojo-jacket-color" width="64" height="64" fill={color}/>
    {motif[album]}
    <text x="4" y="10" fontFamily="var(--lv-font-display)" fontSize={featured ? 7.8 : 5.2} fontWeight="700" fill={coverInk}>{title}</text>
    <path d="M4 12h56" stroke={coverInk} strokeWidth=".35" />
    {featured ? <g fill={coverInk} fontSize="3.2" fontWeight="700"><text x="4" y="60">HarmoDeck</text><text x="54" y="60">{number}</text></g> : null}
  </>;
}

export function DojoResumeRecord({ album }: { readonly album: DojoAlbum }) {
  return <svg className="dojo-home-resume-record" data-dojo-album={album} viewBox="0 0 90 64" aria-hidden="true" focusable="false">
    <g className="dojo-home-resume-vinyl">
      <circle cx="56" cy="32" r="31" fill="#171216" />
      {Array.from({length:18}, (_, i) => <circle key={i} cx="56" cy="32" r={11+i*1.08} fill="none" stroke="#817379" strokeWidth={i%4===0?.35:.12} opacity=".65" />)}
      <circle cx="56" cy="32" r="10" fill={albums[album].color} />
      <circle cx="56" cy="32" r="1.7" fill={coverInk} />
    </g>
    <g className="dojo-home-resume-sleeve"><JacketFace album={album} featured /></g>
  </svg>;
}

function Art({ children, album, testId }: { readonly children: ReactNode; readonly album: DojoAlbum; readonly testId?: string }) {
  return <svg className="dojo-home-art" data-testid={testId} data-dojo-album={album} viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false">
    <g className="dojo-album-disc">
      <circle cx="65" cy="65" r="56" fill="#191718" />
      {[29, 34, 39, 44, 49, 54].map(r =>
        <circle key={r} cx="65" cy="65" r={r} stroke="#62595a" strokeWidth=".8" fill="none" />)}
    </g>
    <g className="dojo-album-sleeve">
      <svg viewBox="0 0 64 64" width={W} height={W}><JacketFace album={album} /></svg>
    </g>
    <rect y={W} height={H-W} width={W} fill="var(--dojo-bg-2)" />
    <svg className="dojo-home-album-live" x="5" y="128" width="120" height="21" viewBox="0 24 130 103" preserveAspectRatio="none">{children}</svg>
  </svg>;
}

/** 定番の進行: three chord cards with the role's line on top, the six key names, and the words under. */
export function StandardArt() {
  const cards = [
    { x: 10, name: "Dm7", fn: "sd" },
    { x: 48, name: "G7", fn: "d" },
    { x: 86, name: "C\u25b37", fn: "t" },
  ] as const;
  const keys = [["C", 20], ["F", 38], ["B\u266d", 56], ["E\u266d", 74], ["A\u266d", 92], ["D\u266d", 110]] as const;
  return <Art album="standard">
    {cards.map((card, index) => <g key={card.name} className="lv-cd-art-step" data-cd-step={index}>
      <rect x={card.x} y="40" width="34" height="26" rx="5" fill={CHIP} />
      <rect x={card.x} y="40" width="34" height="2.5" fill={`var(--lv-fn-${card.fn})`} />
      <text x={card.x + 17} y="58" textAnchor="middle" fontFamily={MONO} fontWeight="700" fontSize="12" fill={TEXT}>{card.name}</text>
    </g>)}
    {keys.map(([name, x]) => <text key={name} x={x} y="96" textAnchor="middle" fontFamily={MONO} fontSize="9" fill={MUTED}>{name}</text>)}
    <text x="65" y="118" textAnchor="middle" fontSize="10" fill={MUTED}>12 キー・ランダムキー</text>
  </Art>;
}

/** 2-5-1 Master: A–D down the left, 4 rows × 12 cells filled by the 48 cells' own state. `next`: the cell 続きから opens (outlined). */
export function MasterArt({ store, next }: { readonly store?: MasterStore; readonly next?: CellKey }) {
  const cells = store ? masterProgressForRange(withCells(store)).cells : {};
  return <Art album="master" testId="home-master-art">
    {(["A", "B", "C", "D"] as const).map((form, row) => <g key={form} className="lv-cd-art-row" data-cd-row={row}>
      <text x="8" y={42 + row * 20} fontFamily={MONO} fontSize="9" fill={MUTED}>{form}</text>
      {Array.from({ length: 12 }, (_, column) => {
        const key = `${"ABCD"[row]}:${column}` as CellKey;
        const status = cells[key]?.status ?? "new";
        return <rect key={key} x={20 + column * 8.6} y={34 + row * 20} width="7" height="12" rx="2" data-state={status} data-next={key === next || undefined}
          stroke={key === next ? ACCENT : undefined} strokeWidth={key === next ? 1.2 : undefined}
          fill={status === "master" ? ACCENT
            : status === "passed" ? "color-mix(in srgb, var(--dojo-accent, #42d8c6) 45%, transparent)"
              : status === "learning" ? "var(--dojo-warn, #f2c14e)" : DARK} />;
      })}
    </g>)}
    {/* P23-47-fix-4: on hover a light column (two keys wide) passes over the 12 keys (A–D together), left to right. */}
    <rect className="lv-cd-art-sweep" x="18.5" y="30" width="18" height="80" rx="3" fill={ACCENT} />
    <text x="65" y="128" textAnchor="middle" fontSize="10" fill={MUTED}>Side A〜D × 12 キー</text>
  </Art>;
}

/** 耳で弾く: a ring (the last score, when there is one) around a speaker, and Am7 ? ? under. */
export function EarArt({ score }: { readonly score?: number }) {
  const round = 2 * Math.PI * 30;
  const part = score === undefined ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return <Art album="ear">
    <circle className="lv-cd-art-ear" cx="65" cy="62" r="30" fill="none" stroke={DARK} strokeWidth="5" />
    {part > 0 ? <circle className="lv-cd-art-ear-progress" cx="65" cy="62" r="30" fill="none" stroke={ACCENT} strokeWidth="5" strokeLinecap="round"
      strokeDasharray={`${round * part} ${round}`} transform="rotate(-90 65 62)" /> : null}
    <path className="lv-cd-art-speaker" d="M56 54h6l8-7v30l-8-7h-6z" fill={ACCENT} />
    {/* P23-47-fix-4: on hover two sound waves leave the speaker. */}
    <path className="lv-cd-art-wave" data-cd-wave="0" d="M75 55a9 9 0 0 1 0 14" fill="none" stroke={ACCENT} strokeWidth="2.6" strokeLinecap="round" />
    <path className="lv-cd-art-wave" data-cd-wave="1" d="M80 50a16 16 0 0 1 0 24" fill="none" stroke={ACCENT} strokeWidth="2.6" strokeLinecap="round" />
    {([[14, "Am7", TEXT], [50, "?", "var(--dojo-muted-2, #44566b)"], [86, "?", "var(--dojo-muted-2, #44566b)"]] as const).map(([x, label, color]) => <g key={x}>
      <rect x={x} y="106" width="30" height="22" rx="5" fill={CHIP} />
      <text x={x + 15} y="121" textAnchor="middle" fontFamily={MONO} fontWeight="700" fontSize="12" fill={color}>{label}</text>
    </g>)}
  </Art>;
}

/** ボイシングドリル: a keyboard of ten white keys (three down), its black keys, a clock, and the words under. */
export function DrillArt() {
  const down = new Set([0, 4, 7]);
  return <Art album="drill">
    {Array.from({ length: 10 }, (_, index) => <rect key={`w${index}`} className="lv-cd-art-key" data-cd-key={index} data-down={down.has(index) || undefined} x={8 + index * 11} y="62" width="10" height="40" rx="2"
      fill={down.has(index) ? ACCENT : "#d9e2ec"} />)}
    {[1, 2, 4, 5, 6, 8, 9].map((index) => <rect key={`b${index}`} x={8 + index * 11 - 3.5} y="62" width="7" height="24" rx="1.5" fill="#141c26" />)}
    <circle cx="98" cy="38" r="16" fill="none" stroke="var(--dojo-border-strong, #2b3c50)" strokeWidth="3" />
    {/* P23-47-fix-4: on hover the stopwatch hand goes round once every 2.4s. */}
    <path className="lv-cd-art-hand" d="M98 38V28" fill="none" stroke={ACCENT} strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="98" cy="38" r="2" fill={ACCENT} />
    <text x="65" y="128" textAnchor="middle" fontSize="10" fill={MUTED}>決まった押さえ方を速く</text>
  </Art>;
}

/** The card chevron as a drawing (the source contract forbids the text glyph). */
export function ChevronRight() {
  return <svg className="dojo-home-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" /></svg>;
}


/** Fixed hit box, with decorative record and sleeve moving independently inside it. */
export function DojoSleeve({ mark, jacket }: { readonly mark: string; readonly jacket?: "guide"|"lab"|"today"|"flash"|"reading"|"saved" }) {
  return <span className="dojo-r6-sleeve" data-dojo-album={jacket} aria-hidden="true">
    <span className="dojo-r6-sleeve-disc" />
    <span className="dojo-r6-sleeve-face">{jacket ? <><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><JacketFace album={jacket} /></svg>{jacket !== "today" && jacket !== "flash" && jacket !== "reading" && jacket !== "saved" && <b>{mark}</b>}</> : mark}</span>
  </span>;
}
