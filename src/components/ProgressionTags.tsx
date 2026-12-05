import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { HoverTip, Popover } from "./ui";

/**
 * P26 C3 R9-3 / R10: the tag pills shared by the progression page and the Vault's right column.
 * Three pills show; the rest fold into 「＋N」, which opens all of them. A pill's ✖ (or Delete on
 * it) removes that tag: a tag the user added leaves the list, an automatic tag is suppressed.
 * 「＋ タグ」 opens the name field only.
 */
export interface ProgressionTagEntry {
  id: string;
  label: string;
  /** True for a tag the user typed (stored in `tags`), false for a tag derived from the progression. */
  mine: boolean;
}

export function displayManualTag(tag: string): string {
  return tag.replace(/^[a-z][a-z0-9-]*:/, "");
}

/** The pills: up to `max` at rest, the rest behind 「＋N」; 「＋ タグ」 follows when `onAdd` is given. */
export function ProgressionTagPills({ tags, max = 3, onRemove, onAdd, testId = "progression-tags" }: {
  tags: readonly ProgressionTagEntry[];
  max?: number;
  onRemove?: (tag: ProgressionTagEntry) => void;
  onAdd?: (tag: string) => boolean;
  testId?: string;
}) {
  const shown = tags.slice(0, max);
  const rest = tags.slice(max);
  const pill = (tag: ProgressionTagEntry) => (
    // V411-01 §2-3: no Windows title on the pill or its ✖; the aria-labels already say what they are.
    <span key={`${tag.mine ? "mine" : "auto"}:${tag.id}`} className="lv-progression-tag" data-mine={tag.mine || undefined}>
      {tag.label}
      {onRemove ? (
        <button
          type="button"
          className="lv-tag-x"
          aria-label={`${tag.label} を外す`}
          onClick={(event) => { event.stopPropagation(); onRemove(tag); }}
          onKeyDown={(event) => {
            if (event.key !== "Delete" && event.key !== "Backspace") return;
            event.preventDefault();
            event.stopPropagation();
            onRemove(tag);
          }}
        >
          <X aria-hidden="true" size={16} />
        </button>
      ) : null}
    </span>
  );
  return (
    <span className="lv-progression-tags" data-testid={testId}>
      {shown.map(pill)}
      {rest.length ? (
        <Popover
          label="すべてのタグ"
          className="lv-tag-pop"
          topLayer
          trigger={(triggerProps) => (
            <button type="button" className="lv-progression-tag lv-tag-more lv-tip-host" aria-label={`ほかのタグ ${rest.length} 個`} {...triggerProps}>
              ＋{rest.length}
              <HoverTip placement="top">すべてのタグを出す</HoverTip>
            </button>
          )}
        >
          <div className="lv-tag-pop-list">{tags.map(pill)}</div>
        </Popover>
      ) : null}
      {onAdd ? <ProgressionTagAdd onAdd={onAdd} /> : null}
    </span>
  );
}

/** 「＋ タグ」: a name field only. Enter adds; empty and duplicate names add nothing; Esc or an outside press closes it. */
export function ProgressionTagAdd({ onAdd }: { onAdd: (tag: string) => boolean }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const close = () => { setOpen(false); setValue(""); };
  const submit = () => {
    const tag = value.trim();
    if (!tag) return;
    if (onAdd(tag)) close();
  };
  return (
    <Popover
      label="タグを足す"
      className="lv-tag-add-pop"
      topLayer
      open={open}
      onOpenChange={(next) => { if (next) setOpen(true); else close(); }}
      trigger={(triggerProps) => (
        <button type="button" className="lv-progression-tag" data-add data-testid="progression-tag-add" {...triggerProps}>＋ タグ</button>
      )}
    >
      <input
        autoFocus
        className="lv-tag-add-input"
        aria-label="タグの名前"
        placeholder="タグの名前"
        autoComplete="off"
        maxLength={80}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter") { event.preventDefault(); submit(); }
          else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
        }}
      />
    </Popover>
  );
}
