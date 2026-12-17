import { useEffect, useRef, useState } from "react";
import { playbackController } from "../../audio/playbackController";
import { usePreviewSound } from "../../components/PreviewSoundProvider";
import { PlayingMark } from "../../components/ui";
import { composition, pc, symbol } from "../../domain/chordDojo/recipes";
import { targetSnapshot } from "../../domain/chordDojo/targetSnapshot";
import { CourseKeyboard } from "./CourseKeyboard";
import { courseNoteNames } from "./courseNoteNames";
import { DojoBackButton } from "./DojoBackButton";
import { GrandStaff } from "./GrandStaff";
import { MiniKeys } from "./GuidedRound";
import { KeysMiniRoll, KeysStudioCover } from "./KeysStudioArt";

const SOURCE = { kind: "practice", id: "guided-course:lv3-map-preview" } as const;

// The familiar Lv2 shapes are transposed to root/quality pairs not used by Lv3's
// frozen confirmation sets. Neither the map audition nor this preview reads a scored item.
export const LEVEL_THREE_EXAMPLES = ([
  [63, "maj7", "長7度の形を E♭ から"],
  [66, "maj7", "同じ形を F♯ から"],
  [61, "min7", "マイナー7の形を D♭ から"],
  [68, "min7", "同じ形を A♭ から"],
] as const).map(([root, quality, hint]) => {
  const built = symbol(root, quality);
  const chord = { ...built, label: built.label.replace("#", "♯") };
  return { chord, hint, notes: composition(root, quality).map((pitchClass) => root + pc(pitchClass - root)) };
});

/** A map-only example: no course plan, MIDI capture, trial clock, or store writes. */
export function GuidedLevelThreePreview({ onBack }: { readonly onBack: () => void }) {
  const { sound } = usePreviewSound();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const main = document.getElementById("main-content");
    if (main !== null) main.scrollTop = 0;
    title.current?.focus({ preventScroll: true });
    return () => {
      generation.current += 1;
      if (playbackController.getState().source?.id === SOURCE.id) playbackController.stop();
    };
  }, []);

  async function hear(next: number) {
    const sample = LEVEL_THREE_EXAMPLES[next];
    if (sample === undefined) return;
    const token = ++generation.current;
    setIndex(next);
    setPlaying(true);
    setFailed(false);
    try {
      await playbackController.play(
        SOURCE,
        { type: "chord", chord: sample.chord, sound, explicitMidiNotes: sample.notes },
        { onEnded() { if (token === generation.current) setPlaying(false); } },
      );
    } catch {
      if (token === generation.current) {
        setPlaying(false);
        setFailed(true);
      }
    }
  }

  const sample = LEVEL_THREE_EXAMPLES[index]!;
  const last = index === LEVEL_THREE_EXAMPLES.length - 1;
  return <div className="guided-course" data-testid="guided-course" data-demo="true" data-stage="demo">
    <header className="gc-head">
      <div className="gc-head-row">
        <DojoBackButton label="ガイド練習" onBack={onBack} />
        <KeysStudioCover family="guide" />
        <div className="gc-head-main">
          <p className="gc-kicker">ガイド練習 · <span data-testid="course-level">Lv3</span></p>
          <h1 ref={title} tabIndex={-1}>見本を見て弾く</h1>
          <p className="gc-sub">12キーで引き出す · 記録なし</p>
        </div>
      </div>
      <div className="gc-meta"><span data-testid="course-progress">見本 {index + 1} / {LEVEL_THREE_EXAMPLES.length}</span></div>
    </header>
    <div className="gc-card" data-testid="course-lv3-preview">
      <section className="gc-card-top gc-r6-demo-reading">
        <p className="gc-instruction">同じ種類のコードを、根音を変えて聴き比べてください。</p>
        <div className="gc-r6-demo-feature" aria-hidden="true" data-playing={playing || undefined}>
          <span>見本 {index + 1} / {LEVEL_THREE_EXAMPLES.length}</span>
          <strong>{sample.chord.label}</strong>
          <KeysMiniRoll pitches={sample.notes} range={[Math.min(...sample.notes) - 2, Math.max(...sample.notes) + 2]} />
        </div>
        <div className="gc-compare">
          {LEVEL_THREE_EXAMPLES.map(({ chord, hint, notes }, position) => (
            <button key={chord.label} type="button" className="gc-cmp"
              aria-label={`${chord.label}を聴く`} aria-pressed={position === index}
              data-playing={position === index && playing ? true : undefined} onClick={() => void hear(position)}>
              <b>{chord.label}</b>
              <span className="gc-cmp-note">{position === index && playing ? <PlayingMark /> : null}{hint}</span>
              <MiniKeys notes={notes} diff={[]} label={`${chord.label} の押さえ方`} />
            </button>
          ))}
        </div>
        <p className="gc-demo-notes" data-testid="course-lv3-preview-notes">{courseNoteNames(sample.notes)}</p>
        <aside className="gc-r6-demo-score" aria-label="見本の構成音">
          <b>見本の構成音</b>
          <GrandStaff quiet compact showFingering={false} cropX={{ x: 0, width: 466 }}
            snapshot={targetSnapshot(`${SOURCE.id}:${index}`, sample.chord, sample.notes)} />
        </aside>
      </section>
      <div className="gc-card-mid gc-keyboard">
        <div className="gc-keyboard-head"><b>鍵盤</b><span>見本の音名</span></div>
        <CourseKeyboard guideNotes={sample.notes} showNames stage />
      </div>
      <div className="gc-card-bottom">
        <p className="gc-note">{failed ? "音源を再生できません。もう一度お試しください。" : "この見本では、回答や練習の記録は残りません。"}</p>
        <div className="gc-actions">
          <button type="button" className="dojo-primary" onClick={() => void hear(last ? 0 : index + 1)}>
            {last ? "最初の見本に戻る" : "次の見本"}
          </button>
        </div>
      </div>
    </div>
  </div>;
}
