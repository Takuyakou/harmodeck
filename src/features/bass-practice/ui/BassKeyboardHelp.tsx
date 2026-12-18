import { useRef, useState } from "react";
import { X } from "lucide-react";
import { Chip, IconButton, Kbd, Popover } from "../../../components/ui";
import type { BassPracticeMode } from "./BassPracticeModeView";

type Shortcut = readonly [key: string, action: string];
const LISTEN = ["Space", "聴く・止める"] as const;
const RECORD = ["R", "録って弾く・録り直す"] as const;
const STOP = ["Esc", "止める"] as const;
const HINT = ["H", "ヒント"] as const;
const RATE = ["1–4", "評価を変える"] as const;

const SHORTCUTS: Readonly<Record<BassPracticeMode, readonly Shortcut[]>> = {
  degree: [LISTEN, RECORD, STOP, ["N", "次のフレーズ"], HINT, RATE, ["T", "別のキーで"]],
  rhythm: [LISTEN, RECORD, STOP, ["N", "次のリズム"], HINT, RATE],
  "root-motion": [LISTEN, RECORD, STOP, ["N", "次の動き"], HINT, RATE],
  bassline: [["Space", "聴く・お手本"], RECORD, STOP, ["N", "記録して次へ"], HINT],
  midi: [["Space", "練習開始・停止"], ["L", "お手本を聴く・止める"], ["← →", "前後の区間"], ["R", "録って弾く・もう一度"], STOP, ["N", "次の区間"]],
};

export function BassKeyboardHelp({ mode }: { readonly mode: BassPracticeMode }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLSpanElement>(null);
  const close = () => {
    setOpen(false);
    trigger.current?.querySelector<HTMLButtonElement>("button[aria-controls]")?.focus({ preventScroll: true });
  };

  return (
    <span ref={trigger}>
      <Popover label="キー操作" className="bass-keys-popover" open={open} onOpenChange={setOpen}
        trigger={(props) => <Chip {...props} aria-label="キー操作">?</Chip>}>
        <header className="bass-keys-head">
          <h2>キー操作</h2>
          <IconButton size="sm" label="キー操作を閉じる" onClick={close}><X size={15} /></IconButton>
        </header>
        <dl className="bass-keys-list" data-stage-keys>
          {SHORTCUTS[mode].map(([key, action]) => <div key={key}>
            <dt><Kbd>{key}</Kbd></dt><dd>{action}</dd>
          </div>)}
        </dl>
      </Popover>
    </span>
  );
}
