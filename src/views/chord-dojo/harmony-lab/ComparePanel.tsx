import { Button } from "../../../components/ui";
import type { CompareExample, HarmonyKey, HarmonyTonality } from "../../../domain/harmonyLab/types";

/**
 * P27-01: the A/B listening band. Each example is one `steps[]` data source: the button plays the whole example and
 * each chord chip previews that one chord. A click only listens — it never moves the practice card (the caller keeps
 * the session untouched). While the Recall answer is concealed the chord names and the explanation are not drawn.
 * P27-03: each example stacks its full title over its chord chips, so a long title (`Harmonic Minor (V7 …`) is never
 * clipped.
 * R6: the principle is visible inside the comparison unless the answer is concealed. OK is always available so
 * the player can close the comparison before, during or after playback without moving the stage.
 */
export interface ComparePanelProps {
  readonly examples: readonly CompareExample[];
  readonly keyPc: HarmonyKey;
  readonly tonality: HarmonyTonality;
  /** Recall before the answer is revealed: no chord names, no note names, no explanation. */
  readonly concealed: boolean;
  readonly isPlaying: (id: string) => boolean;
  readonly onPlayExample: (example: CompareExample) => void;
  readonly onPlayStep: (exampleId: string, index: number, notes: readonly number[]) => void;
  readonly onStop: () => void;
  readonly onConfirm: () => void;
  readonly principle: string;
  readonly soundLocked?: boolean;
}

/** Individual chords replace the sequence, but shouldn't highlight the sequence's own button. */
export const compareChordPlaybackId = (exampleId: string, index: number): string => `compare-chord:${exampleId}:${index}`;

export function ComparePanel(props: ComparePanelProps) {
  const { examples, concealed } = props;
  return <section className="hl-compare" aria-label="A/B 聴き比べ" data-testid="harmony-lab-compare">
    <div className="hl-compare-head">
      <span className="hl-compare-kicker">A/B 聴き比べ</span>
      {props.soundLocked ? <span className="hl-compare-spacer hl-compare-locked" data-testid="harmony-lab-compare-locked">弾き終わると聴けます</span> : concealed ? <span className="hl-compare-spacer" aria-hidden="true" /> : <p className="hl-compare-principle" data-testid="harmony-lab-principle" >{props.principle}</p>}
    </div>
    <div className="hl-compare-row">
      {examples.map((example) => {
        const playing = props.isPlaying(`example:${example.id}`);
        return <div className="hl-compare-example" key={example.id} data-playing={playing || undefined} data-example={example.id}>
          <button
            type="button"
            className="hl-compare-play"
            data-testid={`harmony-lab-example-${example.id}`}
            aria-pressed={playing}
            disabled={props.soundLocked || example.steps.length === 0 || example.steps.some(step => !step.expectedVoicing.length)}
            onClick={() => (playing ? props.onStop() : props.onPlayExample(example))}
          >
            <span className="hl-compare-mark" aria-hidden="true">{example.id}</span>
            <span className="hl-compare-name">{concealed ? `例 ${example.id} を聴く` : example.title}</span>
            <span className="hl-compare-listen" aria-hidden="true">{playing ? "停止" : "通して聴く"}</span>
          </button>
          <ol className="hl-compare-chords" aria-label={concealed ? undefined : `${example.title}の和音`}>
            {example.steps.map((step, index) => {
              const id = `example:${example.id}:${index}`;
              const chordPlaying = props.isPlaying(compareChordPlaybackId(example.id, index));
              const sounding = chordPlaying || props.isPlaying(id);
              return <li key={`${example.id}:${index}`}>
                <button
                  type="button"
                  className="hl-compare-chord"
                  data-testid={`harmony-lab-example-${example.id}-chord-${index}`}
                  data-playing={sounding || undefined}
                  aria-pressed={chordPlaying}
                  disabled={props.soundLocked || step.expectedVoicing.length === 0}
                  aria-label={concealed ? `例 ${example.id} の ${index + 1} 番目の和音を聴く` : `${step.chordSymbol} を聴く`}
                  onClick={() => chordPlaying ? props.onStop() : props.onPlayStep(example.id, index, step.expectedVoicing)}
                >
                  <b>{concealed ? "?" : step.chordSymbol}</b>
                  {concealed ? null : <small>{step.noteNames.slice(step.lhNotes.length).join(" ")}</small>}
                </button>
              </li>;
            })}
          </ol>
        </div>;
      })}
    </div>
    <div className="hl-compare-footer">
      <Button type="button" variant="secondary" size="sm" className="hl-compare-stop"
        data-testid="harmony-lab-compare-stop" onClick={props.onStop}>再生を止める</Button>
      <Button type="button" variant="primary" size="sm" className="hl-compare-confirm"
        data-testid="harmony-lab-compare-confirm" onClick={props.onConfirm}>OK</Button>
    </div>
  </section>;
}
