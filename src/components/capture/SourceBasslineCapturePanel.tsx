import { useId } from "react";
import { Select, Switch } from "../ui";
import type { AnalysisSessionVoice } from "../../domain/midi/preAnalysis/types";
import type { SourceBasslineCaptureAssessment } from "../../domain/sourceBassline";

/** V420-UI-1: one switch row in the save form. Turning it on is the consent; the part is preselected; no range to pick. */
export function SourceBasslineCapturePanel({
  voices,
  selectedVoiceId,
  assessment,
  optedIn,
  onVoiceChange,
  onOptInChange,
}: {
  voices: readonly AnalysisSessionVoice[];
  selectedVoiceId: string;
  assessment: SourceBasslineCaptureAssessment;
  optedIn: boolean;
  onVoiceChange: (voiceId: string) => void;
  onOptInChange: (enabled: boolean) => void;
}) {
  const id = useId();
  const titleId = `${id}-title`;
  const subId = `${id}-sub`;
  const available = assessment.snapshot !== undefined;
  const selected = voices.find((voice) => voice.id === selectedVoiceId);
  return (
    <section className="lv-cw-bassline" aria-labelledby={titleId} data-testid="source-bassline-capture-panel" data-available={available || undefined}>
      <Switch
        checked={optedIn && available}
        disabled={!available}
        onChange={onOptInChange}
        aria-labelledby={titleId}
        aria-describedby={subId}
        data-testid="source-bassline-switch"
      />
      <div className="lv-cw-bassline-body">
        <p id={titleId} className="lv-cw-bassline-title">元のベースラインも保存する</p>
        <p id={subId} className="lv-cw-bassline-sub" data-testid="source-bassline-sub">
          {available ? "Bass Practice で、この曲のベースを練習できます" : reasonCopy(assessment.reason)}
        </p>
        {voices.length > 1 || available ? (
          <p className="lv-cw-bassline-meta">
            <span>パート</span>
            {voices.length > 1 ? (
              <Select
                wrapperClassName="lv-cw-bassline-select"
                value={selectedVoiceId}
                aria-label="ベースのパート"
                data-testid="source-bassline-voice"
                onChange={(event) => onVoiceChange(event.target.value)}
              >
                {voices.map((voice) => <option key={voice.id} value={voice.id}>{voice.displayName}</option>)}
              </Select>
            ) : <b>{selected?.displayName ?? ""}</b>}
            {available ? <span data-testid="source-bassline-summary">{`· ${assessment.noteCount} 音 · ${assessment.bars} 小節`}</span> : null}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function reasonCopy(reason: SourceBasslineCaptureAssessment["reason"]): string {
  if (reason === "select-voice") return "ベースのパートを選んでください";
  if (reason === "voice-ineligible") return "このパートは保存できません。ほかのパートを選んでください";
  if (reason === "range-ineligible") return "この範囲では保存できません（同じ MIDI の 1〜12 小節まで）";
  if (reason === "meter-ineligible") return "途中で拍子が変わる曲なので、保存できません";
  if (reason === "timing-unavailable") return "音の長さを読み取れないため、保存できません";
  if (reason === "empty") return "この範囲にベースの音がありません";
  if (reason === "source-unavailable" || reason === "source-misaligned" || reason === "analysis-unavailable" || reason === "analysis-mismatch") {
    return "この MIDI からは、元のベースラインを取り出せません";
  }
  return "ベースラインが大きすぎるため、保存できません";
}
