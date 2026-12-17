/** V420-CD: the list of packs (CD 01 · CD 07 · CD 08), driven by custom-drill-v1.json. */
import { usePanelChange } from "../../components/motion/usePanelChange";
import { useCallback, useEffect, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { ContextMenu } from "../../components/ContextMenu";
import { Presence } from "../../components/motion/Presence";
import type { NotificationTone } from "../../components/notifications";
import type { DrillEntry, DrillListFilter, DrillSort } from "../../domain/customDrill/progress";
import { drillListCounts, drillListState, matchesFilter, nextStage, sortDrillEntriesBy } from "../../domain/customDrill/progress";
import { SegmentedControl, Select } from "../../components/ui/controls";
import { deletedSampleIds, type CustomDrillFile } from "../../domain/customDrill/records";
import { DRILL_RULES } from "../../domain/customDrill/rules";
import { DrillMini } from "./DrillLane";
import { calibrationText, cardMeta, kindLabel, STAGE_NAMES, stageTitle, stateLabel } from "./drillLabels";

export interface DrillListScreenProps {
  readonly file: CustomDrillFile;
  readonly now: Date;
  readonly filter: DrillListFilter;
  readonly onFilter: (filter: DrillListFilter) => void;
  readonly onNew: () => void;
  readonly onOpen: (id: string) => void;
  readonly onCalibrate: () => void;
  readonly onDelete: (id: string) => void;
  readonly onRestore: () => void;
  readonly setToast: (message?: string, tone?: NotificationTone) => void;
}

const SORT_KEY = "loop-vault:custom-drill-sort:v1";
const SORT_LABELS: Readonly<Record<DrillSort, string>> = {
  played: "最後に弾いた順",
  created: "作った順",
  name: "名前順",
  progress: "進み具合順",
};
const SORT_ORDER: readonly DrillSort[] = ["played", "created", "name", "progress"];

function readSort(): DrillSort {
  try {
    const raw = localStorage.getItem(SORT_KEY);
    return SORT_ORDER.includes(raw as DrillSort) ? raw as DrillSort : "played";
  } catch {
    return "played";
  }
}

type DrillKindFilter = "all" | "comping" | "sequence";

export function DrillListScreen({ file, now, filter, onFilter, onNew, onOpen, onCalibrate, onDelete, onRestore, setToast }: DrillListScreenProps) {
  const [menuId, setMenuId] = useState<string>();
  // V420-REL 1-2c: the kind filter and the order (the order is remembered).
  const [kind, setKind] = useState<DrillKindFilter>("all");
  const [sort, setSort] = useState<DrillSort>(readSort);
  const chooseSort = (next: DrillSort) => {
    setSort(next);
    try { localStorage.setItem(SORT_KEY, next); } catch { /* the choice still holds for this visit */ }
  };
  const [confirmId, setConfirmId] = useState<string>();
  // V432-1 U14: a right-click (or Shift+F10 / the menu key) on a card opens the Vault's right-click window.
  const [cardMenu, setCardMenu] = useState<{ id: string; x: number; y: number; keyboard: boolean }>();
  const openCardMenu = (id: string, x: number, y: number, keyboard: boolean) => {
    setMenuId(undefined);
    setCardMenu({ id, x, y, keyboard });
  };
  const onCardContextMenu = (id: string) => (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    // A menu-key press reaches here with no pointer position: open at the card's corner instead.
    const fromKey = event.clientX === 0 && event.clientY === 0;
    openCardMenu(id, fromKey ? box.left + 16 : event.clientX, fromKey ? box.top + 16 : event.clientY, fromKey);
  };
  const onCardKeyDown = (id: string) => (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
    event.preventDefault();
    const box = event.currentTarget.getBoundingClientRect();
    openCardMenu(id, box.left + 16, box.top + 16, true);
  };
  const closeCardMenu = () => {
    const back = cardMenu && document.activeElement?.closest('[data-testid="cd-context-menu"]') ? cardMenu.id : undefined;
    setCardMenu(undefined);
    if (back) document.querySelector<HTMLElement>(`[data-testid="cd-card-${CSS.escape(back)}"]`)?.focus();
  };
  // Opened from the keyboard, the first item takes the focus (as in the 「…」 menu).
  useEffect(() => {
    if (!cardMenu?.keyboard) return undefined;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[data-testid="cd-context-menu"] [role="menuitem"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [cardMenu]);

  // V420-UI-1: the card's menu closes like the app's other menus — a press outside it, Escape, a scroll or a resize.
  const focusMore = (id: string) => document.querySelector<HTMLElement>(`[data-testid="cd-more-${CSS.escape(id)}"]`)?.focus();
  useEffect(() => {
    if (!menuId) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target && typeof target.closest === "function" && target.closest(".cd-menu, .cd-more")) return;
      setMenuId(undefined);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuId(undefined);
      focusMore(menuId);
    };
    const close = () => setMenuId(undefined);
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [menuId]);

  // Presence mounts asynchronously; focus only the active menu's first item when it is shown.
  const focusFirstMoreItem = useCallback((element: HTMLButtonElement | null) => {
    element?.focus({ preventScroll: true });
  }, []);

  const onMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = index < 0 ? (step > 0 ? 0 : items.length - 1) : (index + step + items.length) % items.length;
      items[next]!.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      items[0]!.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]!.focus();
    } else if (event.key === "Tab") {
      setMenuId(undefined);
    }
  };

  const entries = Object.values(file.entries) as DrillEntry[];
  const counts = drillListCounts(entries, now);
  const kindCounts = {
    comping: entries.filter((entry) => entry.pack.kind === "comping").length,
    sequence: entries.filter((entry) => entry.pack.kind === "sequence").length,
  };
  const shown = sortDrillEntriesBy(entries, sort)
    .filter((entry) => matchesFilter(drillListState(entry.progress, now), filter))
    .filter((entry) => kind === "all" || entry.pack.kind === kind);
  const atCap = counts.all >= DRILL_RULES.maxPacks;
  const deleted = deletedSampleIds(file).length;
  const gridRef = usePanelChange<HTMLUListElement>(filter + ":" + kind);
  const countText = counts.all >= DRILL_RULES.showCapFrom ? `${counts.all} / ${DRILL_RULES.maxPacks}` : String(counts.all);
  const confirming = confirmId ? file.entries[confirmId] : undefined;
  const cardMenuEntry = cardMenu ? file.entries[cardMenu.id] : undefined;

  const copyJson = async (entry: DrillEntry) => {
    setMenuId(undefined);
    try {
      await navigator.clipboard.writeText(JSON.stringify(entry.pack, null, 2));
      setToast("JSON をコピーしました", "success");
    } catch {
      setToast("コピーできませんでした", "error");
    }
  };

  return <><section className="dojo hl cd" data-testid="cd-list">
    <header className="hl-map-head">
      <div className="hl-map-title">
        <h1>ドリルの一覧</h1>
        <span className="cd-list-sub"><small className="cd-count" data-testid="cd-count">{countText}</small></span>
      </div>
      <div className="hl-map-pills">
        <button type="button" className="hl-pill cd-pill-button" data-testid="cd-calibration-pill" onClick={onCalibrate}>
          <span>タイミング合わせ</span><span className="cd-pill-sub">{calibrationText(file.calibration)}</span>
        </button>
        <button type="button" className="cd-new" data-testid="cd-new" onClick={onNew} disabled={atCap}>＋ 新しく作る</button>
      </div>
    </header>
    {atCap ? <p className="hl-muted cd-cap">100 個までです。使わない物を消してください</p> : null}
    <div className="cd-toolbar">
      <SegmentedControl
        label="状態"
        value={filter}
        onChange={onFilter}
        options={[
          { value: "all", label: <>すべて<small>{counts.all}</small></>, testId: "cd-filter-all" },
          { value: "open", label: <>未着手<small>{counts.open}</small></>, testId: "cd-filter-open" },
          { value: "active", label: <>進行中<small>{counts.active}</small></>, testId: "cd-filter-active" },
          { value: "clear", label: <>クリア<small>{counts.clear}</small></>, testId: "cd-filter-clear" },
        ]}
      />
      <SegmentedControl
        label="種類"
        value={kind}
        onChange={setKind}
        options={[
          { value: "all", label: "全部の種類", testId: "cd-kind-all" },
          { value: "comping", label: <>バッキング<small>{kindCounts.comping}</small></>, testId: "cd-kind-comping" },
          { value: "sequence", label: <>単音ライン<small>{kindCounts.sequence}</small></>, testId: "cd-kind-sequence" },
        ]}
      />
      <span className="cd-sort-field">
        <small aria-hidden="true">並び順</small>
        <Select className="lv-input" wrapperClassName="cd-sort" aria-label="並び順" data-testid="cd-sort" value={sort} onChange={(event) => chooseSort(event.target.value as DrillSort)}>
          {SORT_ORDER.map((value) => <option key={value} value={value}>{SORT_LABELS[value]}</option>)}
        </Select>
      </span>
    </div>
    {shown.length === 0 ? <p className="hl-muted">この絞り込みに入るドリルはありません</p> : (
      <ul ref={gridRef} className="cd-grid">
        {shown.map((entry) => {
          const state = drillListState(entry.progress, now);
          return <li key={entry.id} className="cd-cell">
            <button type="button" className="cd-card" data-state={state} data-testid={`cd-card-${entry.id}`} onClick={() => onOpen(entry.id)}
              onContextMenu={onCardContextMenu(entry.id)} onKeyDown={onCardKeyDown(entry.id)}>
              <span className="cd-card-head">
                <span className="cd-card-identity">
                  <span className="cd-sleeve" data-cover={entry.sampleId} data-kind={entry.pack.kind} aria-hidden="true"><i /></span>
                  <span className="cd-kind" data-kind={entry.pack.kind}>{kindLabel(entry.pack.kind)}</span>
                </span>
                <span className={`cd-state cd-state-${state}`}>{stateLabel(state)}</span>
              </span>
              <span className="cd-card-title">{entry.pack.title.split(/([0-9０-９]+(?:度|小節|拍|音|キー))/u).map((part, index) =>
                index % 2 ? <span key={index} className="cd-card-title-unit">{part}</span> : part)}</span>
              <span className="cd-card-goal">{entry.pack.goal}</span>
              <DrillMini pack={entry.pack} />
              <span className="cd-card-meta">{cardMeta(entry.pack)}</span>
              <span className="cd-card-foot">
                <span className="hl-bar" aria-hidden="true"><i style={{ width: `${entry.progress.passedStage / 5 * 100}%` }} /></span>
<span className="cd-card-rung">{state === "clear"
                  ? "5 つの段階を全部終了"
                  : state === "tomorrow"
                    ? `次は ⑤ ${STAGE_NAMES[entry.pack.kind][4]}（確かめ）`
                    : `次は ${stageTitle(entry.pack.kind, nextStage(entry.progress))}`}</span>
              </span>
            </button>
            <button type="button" className="cd-more" aria-label={`${entry.pack.title} の操作`} data-testid={`cd-more-${entry.id}`} aria-expanded={menuId === entry.id || undefined} onClick={() => setMenuId((current) => current === entry.id ? undefined : entry.id)}>
              <span aria-hidden="true">…</span>
            </button>
            <Presence show={menuId === entry.id} exitMs={120}>{(presence) => (
              <div className="cd-menu lv-motion-pop" role="menu" aria-label={`${entry.pack.title} の操作`}
                data-presence={presence.state} onTransitionEnd={presence.onTransitionEnd} onKeyDown={onMenuKey}>
                <button type="button" role="menuitem" ref={menuId === entry.id && presence.state === "shown" ? focusFirstMoreItem : undefined}
                  onClick={() => void copyJson(entry)}>JSON をコピー<small>AI に直させる時に</small></button>
                <div className="cd-menu-sep" role="separator" />
                <button type="button" role="menuitem" data-danger="true" data-testid={`cd-delete-${entry.id}`} onClick={() => { setMenuId(undefined); setConfirmId(entry.id); }}>消す</button>
              </div>
            )}</Presence>
          </li>;
        })}
      </ul>
    )}
    {deleted > 0 ? <div className="cd-foot-row">
      <button type="button" className="cd-restore" data-testid="cd-restore-samples" onClick={onRestore}>見本を戻す<small>消した見本 {deleted}</small></button>
    </div> : null}
    <ConfirmDialog
      open={confirming !== undefined}
      tone="danger"
      title="ドリルを消す"
      description={confirming ? `「${confirming.pack.title}」を消します。段の進みと記録も消えます。元には戻せません。` : ""}
      cancelLabel="取り消す"
      confirmLabel="消す"
      onConfirm={() => { if (confirmId) onDelete(confirmId); setConfirmId(undefined); }}
      onCancel={() => setConfirmId(undefined)}
    />
  </section>
  {/* Outside the .dojo section, so the Chord Dojo button rule does not restyle the Vault's menu items. */}
  {cardMenu && cardMenuEntry ? <ContextMenu x={cardMenu.x} y={cardMenu.y} testId="cd-context-menu" closeOnScroll onClose={closeCardMenu}
    items={[
      { label: "JSON をコピー", hint: "AI に直させる時に", onSelect: () => void copyJson(cardMenuEntry) },
      { separator: true },
      { label: "消す", danger: true, onSelect: () => setConfirmId(cardMenuEntry.id) },
    ]} /> : null}
  </>;
}
