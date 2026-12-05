import type { AppCopy } from "../i18n";
import { usePreviewSound } from "./PreviewSoundProvider";
import { SegmentedControl } from "./ui";

/** P8.9-08: header preview tone as the mock's ピアノ／エレピ segment (RHome.dc.html). Same saved preference. */
export function GlobalPreviewSoundSelector({ copy }: { copy: AppCopy }) {
  const { sound, setSound } = usePreviewSound();
  // V411-02 §1-1: the two words say what they are, so neither a native title nor a hover chip is shown.
  return (
    <SegmentedControl
      label={copy.capture.previewSound}
      className="lv-header-segmented shrink-0"
      value={sound}
      onChange={setSound}
      options={[
        { value: "piano", label: copy.capture.piano },
        { value: "electric-piano", label: copy.capture.electricPiano },
      ]}
    />
  );
}
