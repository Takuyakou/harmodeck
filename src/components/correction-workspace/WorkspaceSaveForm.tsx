import { displayChordLabel } from "../../ui/chordText";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useReserveBottomSpace } from "../notifications";
import { FoldDrawer } from "./FoldDrawer";
import { canCancelAfterModalHandoff, isBackgroundKeyBlocked } from "../ui/backgroundKeys";

import { Check, Save } from "lucide-react";
import { ChevronRight } from "lucide-react";
import { Button, Kbd, useSaveButtonState } from "../ui";
import type { CorrectionModel } from "../../domain/correction/correctionModel";
import { buildSaveCandidate, cardsInRange, type SaveCandidateResult, type SaveProblem, type SaveRange } from "../../domain/correction/saveCandidate";
import { screenToSource } from "../../domain/correction/barMap";
import type { ChordTimelineItem, ProgressionBlockCandidate, SongIdea } from "../../domain/types";
import type { AppCopy } from "../../i18n";
import { Modal } from "../Modal";
import { progressionName,changedProgressionCards } from "../../domain/progressionWorkspace/progressionWorkspace";
import type { SavedProgressionBlock } from "../../domain/types";

export type SaveReady = Extract<SaveCandidateResult, { ok: true }>;

/** What the screen that mounts the workspace does with a save (CaptureView → useCaptureSave). */
/** Ephemeral Capture range controls; the Bass sheet never creates a separate saved range. */
export interface WorkspaceBasslineRangeControls {
  bounds: SaveRange;
  currentBar: number;
  whole: boolean;
  reopen: boolean;
  changeRange: (range: SaveRange | undefined) => string | undefined;
  close: () => void;
}

export interface WorkspaceSaveActions {
  ideas: SongIdea[];
  defaultNextAction: string;
  copy: AppCopy;
  titleFor: (candidate: ProgressionBlockCandidate) => string;
  /** The new idea's id, or undefined when it was not saved. */
  onCreate: (ready: SaveReady, title: string, nextAction: string, userVerified: boolean, extra?: SaveExtra, options?: SaveCreateOptions) => string | undefined;
  onAppend: (ready: SaveReady, ideaId: string, userVerified: boolean, extra?: SaveExtra) => boolean;
  onCopyMemo: (candidate: ProgressionBlockCandidate, ideaId: string) => boolean;
  /** 「詳しい設定」: the source-bassline panel for this range, or null when the song has no bass to keep. */
  renderBassline?: (ready: SaveReady, rangeControls?: WorkspaceBasslineRangeControls) => ReactNode;
  /** V420-UI-3: the switch's state, for the closed 「詳しい設定」 row's small mark. */
  basslineOn?: (ready: SaveReady) => boolean;
}

/** Only present for the explicit navigation review; ordinary saves continue using WorkspaceSaveActions. */
export interface WorkspaceLeaveSave {
  commit: (ready: SaveReady, name: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  cancel: () => void;
  acknowledge: (whole: boolean) => void;
}

/** P10.2 §10.3: on the save button's title and in the save dialog, no longer a line of its own. */
const SAVE_NOTE = "保存すると、外した音は戻せなくなります";

/** P10.3 §4: what a save by section adds (the section's name in the progression's memo). */
export interface SaveExtra {
  memoNote?: string;
}

/**
 * V433 U19: a save started by Ctrl+Enter. It stays on the capture screen (the screen decides where to
 * go next) and speaks through the named notice instead of the generic one.
 */
export interface SaveCreateOptions {
  stayOnCapture?: boolean;
  silent?: boolean;
}

export const rangeKey = (range: SaveRange) => `${range.startBar}-${range.endBar}`;
export const rangeLabel = (range: SaveRange) => range.startBar === range.endBar ? `${range.startBar}小節` : `${range.startBar}〜${range.endBar}小節`;

/**
 * Spec v2.4 §10.1: the save form for the chosen range, pinned to the bottom of the right
 * panel (P10.2 §10.3): the range and 範囲を外す, the names, the new song's name (P23-16 W3), Vault に保存 and 「おすすめの範囲」.
 */
function CaptureWorkspaceSaveForm({ model, timeline, range, saved, actions, onGoToCard, onSaved, whole = false, initialProblems, onSavedByShortcut, basslineRangeControls, leaveSave }: {
  model: CorrectionModel;
  timeline: readonly ChordTimelineItem[];
  range: SaveRange;
  saved: boolean;
  actions: WorkspaceSaveActions;
  onGoToCard: (cardId: string) => void;
  onSaved: (kind?: "durable-range") => void;
  leaveSave?: WorkspaceLeaveSave;
  /** P10.2 addendum 2 §1: no range chosen — the whole song is saved (「曲全体を保存」). */
  whole?: boolean;
  /** V433 U19: a quick save could not save — the reasons show from the moment the form opens. */
  initialProblems?: readonly SaveProblem[];
  /** V433 U19: Ctrl+Enter saved; the screen decides where to go (the save is already made). */
  onSavedByShortcut?: (saved: { readonly ideaId: string; readonly title: string; readonly whole: boolean }) => void;
  basslineRangeControls?: WorkspaceBasslineRangeControls;
}) {
  const [problems, setProblems] = useState<SaveProblem[] | undefined>(
    initialProblems?.length ? [...initialProblems] : undefined,
  );
  const saveBtn = useSaveButtonState();
  const pendingLeaveSave = useRef(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState<string>();
  const actionsRef = useRef<HTMLDivElement>(null);
  const cards = cardsInRange(model, range);
  // V420-UI-3: 「詳しい設定」 opens by itself on the first visit; the choice stays while the range changes.
  const [advancedOpen, setAdvancedOpen] = useState(() => basslineRangeControls?.reopen ?? false);
  // Built when needed: the form shows names; the candidate is made on save.
  const check = (): SaveReady | undefined => {
    const result = buildSaveCandidate(model, range, timeline);
    setProblems(result.ok ? undefined : result.problems);
    return result.ok ? result : undefined;
  };
  const preview = buildSaveCandidate(model, range, timeline);
  // C9a / V420-UI-3: 「詳しい設定」 (folded, closed at first) holds the 元のベースライン row, only when there is something in it (a song without bass renders nothing).
  const bassline = preview.ok && actions.renderBassline ? actions.renderBassline(preview, basslineRangeControls) : null;
  const removed = model.context.removedBars ?? [];
  const crossesCut = screenToSource((range.startBar - 1) * model.context.meter, range.endBar * model.context.meter, removed).length > 1;
  // P23-16 W3: the new song's name in the box; until it is typed, the name the save always offered (it follows edits).
  const [typedName, setTypedName] = useState<string>();
  const key = rangeKey(range);
  const [nameRange, setNameRange] = useState(key);
  if (nameRange !== key) { setNameRange(key); setTypedName(undefined); } // another range: its own offered name
  const offeredName = preview.ok ? actions.titleFor(preview.candidate) : rangeLabel(range);
  const name = typedName ?? offeredName;
  // V410-01-fix-1: one click saves with the name already in the form; the popover no longer asks a second time.
  const blockedReason = !name.trim()
    ? "名前を入れると保存できます"
    : problems?.length ? "直す所があります" : undefined;
  // V433 U19: Ctrl+Enter saves what the button saves; two quick presses save one progression.
  const lastShortcutSaveRef = useRef(0);
  const saveNowRef = useRef<(byKeyboard?: boolean) => void>(() => undefined);
  const cancelLeaveRef = useRef<() => boolean>(() => false);
  const saveFormRef = useRef<HTMLElement>(null);
  useReserveBottomSpace(saveFormRef);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (canCancelAfterModalHandoff(event, saveFormRef.current) && cancelLeaveRef.current()) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter" || event.shiftKey || event.altKey) return;
      // review #29's window check, plus the right-click menus (a role="menu" is not a dialog).
      if (event.repeat || event.isComposing || isBackgroundKeyBlocked(event) || document.querySelector("[role='menu']")) return;
      event.preventDefault();
      event.stopPropagation();
      saveNowRef.current(true);
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);
  const cancelLeave = () => {
    if (!leaveSave || pendingLeaveSave.current) return false;
    setLeaveError(undefined);
    leaveSave.cancel();
    return true;
  };
  cancelLeaveRef.current = cancelLeave;
  const saveForLeave = async (ready: SaveReady, trimmed: string, request: WorkspaceLeaveSave) => {
    pendingLeaveSave.current = true;
    setLeaveBusy(true);
    setLeaveError(undefined);
    try {
      const result = await request.commit(ready, trimmed);
      if (!result.ok) { setLeaveError(result.message); return; }
      saveBtn.succeed();
      onSaved(whole ? undefined : "durable-range");
      request.acknowledge(whole);
    } catch {
      setLeaveError("保存を確認できませんでした。もう一度お試しください。");
    } finally {
      pendingLeaveSave.current = false;
      setLeaveBusy(false);
    }
  };
  const saveNow = (byKeyboard = false) => {
    if (pendingLeaveSave.current) return;
    if (byKeyboard && Date.now() - lastShortcutSaveRef.current < 800) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setProblems([{ cardId: "", text: "名前を入れると保存できます" }]);
      return;
    }
    const ready = check();
    if (!ready) return;
    if (leaveSave) { void saveForLeave(ready, trimmed, leaveSave); return; }
    const id = actions.onCreate(ready, trimmed, actions.defaultNextAction, false, undefined,
      byKeyboard ? { stayOnCapture: true, silent: true } : undefined);
    if (!id) return;
    saveBtn.succeed();
    if (byKeyboard) lastShortcutSaveRef.current = Date.now();
    onSaved();
    if (byKeyboard) onSavedByShortcut?.({ ideaId: id, title: trimmed, whole });
  };
  saveNowRef.current = saveNow;
  return (
    <section ref={saveFormRef} className="lv-cw-save" aria-label="保存" aria-busy={leaveBusy || undefined} data-testid="correction-save-form" data-whole={whole || undefined} data-leave-review={Boolean(leaveSave) || undefined}>
      {leaveSave ? <div className="lv-cw-reason" data-testid="capture-leave-save-prompt">
        <div className="lv-cw-row-between">
          {leaveError
            ? <span role="alert" tabIndex={0} data-testid="capture-leave-save-error">{leaveError}</span>
            : <span>{whole ? "曲全体の保存を確認できたら移ります。" : "選んだ範囲だけを保存し、この画面に残ります。"}</span>}
          <button type="button" className="lv-cw-btn" onClick={cancelLeave} disabled={leaveBusy}>移動を取り消す</button>
        </div>
      </div> : null}
      <div className="lv-cw-row-between">
        <h4 className="lv-cw-h4">
          保存する範囲{" "}
          <span className="lv-cw-save-range" data-testid="correction-save-range">
            {whole ? `曲全体（${rangeLabel(range)}）` : <>{rangeLabel(range)}（{cards.length}コード）・ループもこの範囲</>}{saved ? <span className="lv-cw-saved">保存済み</span> : null}
          </span>
        </h4>
        {/* P10.3 §3: 範囲を外す is the × on the range chip in the control bar. */}
      </div>
      {whole ? null : <p className="lv-cw-save-names">{cards.map((card) => card.name.label).join("  ")}</p>}
      {problems?.length ? (
        <div className="lv-cw-reason" role="alert" data-testid="correction-save-problems">
          <b>保存できません</b>
          {problems.map((problem) => (
            <div key={`${problem.cardId}-${problem.text}`} className="lv-cw-row-between">
              <span>{problem.text}</span>
              {problem.cardId ? <button type="button" className="lv-cw-btn" onClick={() => onGoToCard(problem.cardId)}>このカードへ</button> : null}
            </div>
          ))}
        </div>
      ) : null}
      {crossesCut ? (
        <p className="lv-cw-muted" data-testid="correction-save-source-note">
          詰めた所をまたぐため、元の MIDI の位置は残りません。ボイシングとベースラインは元の音から取りません。
        </p>
      ) : null}
      {bassline ? (
        <div className="lv-cw-adv" data-testid="correction-save-advanced">
          <button type="button" className="lv-cw-adv-head" aria-expanded={advancedOpen} data-testid="correction-save-advanced-toggle"
            onClick={() => setAdvancedOpen((open) => !open)}>
            <ChevronRight size={16} aria-hidden="true" className="lv-cw-reco-chev" data-open={advancedOpen || undefined} />
            詳しい設定
            {!advancedOpen && preview.ok && actions.basslineOn?.(preview)
              ? <span className="lv-cw-adv-pill" data-testid="correction-save-advanced-pill">ベースラインも保存</span> : null}
          </button>
          <FoldDrawer open={advancedOpen}><div className="lv-cw-adv-body">{bassline}</div></FoldDrawer>
        </div>
      ) : null}
      <div ref={actionsRef} className="lv-cw-save-actions">
        <span className="sr-only" data-testid="save-progression-note">{SAVE_NOTE}</span>
        <label className="lv-cw-save-name">
          <span>名前</span>
          <input name="workspace-save-name" aria-label="新しい曲の名前" autoComplete="off" maxLength={80} value={name} onChange={(event) => setTypedName(event.target.value)} data-testid="correction-save-name" />
        </label>
        <Button
          type="button"
          variant="primary"
          className="lv-cw-save-primary"
          data-kind="primary"
          data-save-state={saveBtn.state}
          data-testid="correction-save-direct"
          disabled={leaveBusy || Boolean(blockedReason)}
          onClick={() => saveNow()}
        >
          {leaveBusy || saveBtn.state === "busy" ? <><span className="lv-save-spin" aria-hidden="true" /><span>保存中…</span></>
            : saveBtn.state === "done" ? <><Check aria-hidden="true" size={16} /><span>保存しました</span></>
            : <><Save aria-hidden="true" size={16} />{leaveSave
              ? whole ? "曲全体を保存して移る" : "この範囲だけ保存"
              : whole ? "曲全体を保存" : "Deck に保存"}</>}
       </Button>
      </div>
      {/* V433 U19: the keys do different things, so the words beside them say which. */}
      <p className="m-0 text-right text-[11px] text-[var(--lv-text-muted)]" data-testid="correction-save-shortcut">
        <Kbd className="!opacity-100">Ctrl+Enter</Kbd> {leaveSave ? "上のボタンと同じ" : whole ? "保存して次の MIDI へ" : "保存"}
      </p>
      {leaveBusy ? <Modal ariaLabel="保存を確認中" onClose={() => undefined} closeOnBackdrop={false} panelClassName="w-full max-w-md p-5">
        <p role="status" className="m-0">Deck への保存を確認しています。</p>
      </Modal> : null}
    </section>
  );
}

/** P10.1 §8 / P10.2 §10.3: the save panel when there is nothing to save (no cards at all). */
export function NoSaveRange() {
  const actionsRef = useRef<HTMLDivElement>(null);
  return (
    <section className="lv-cw-save" aria-label="保存" data-testid="correction-save-form" data-empty>
      <div className="lv-cw-row-between">
        <h4 className="lv-cw-h4">保存する範囲</h4>
      </div>
      <p className="lv-cw-muted" data-testid="correction-save-range">保存できるカードがありません。</p>
      <div ref={actionsRef} className="lv-cw-save-actions">
        <button type="button" className="lv-cw-btn" data-kind="primary" disabled>Deck に保存</button>
      </div>
    </section>
  );
}

/**
 * Open or closed, remembered on this device. P10.2 addendum 1 §2: closed at first, so the
 * key moved to v2 (the P10.1 key, which opened at first, is not read).
 */
const RECOMMENDED_OPEN_KEY = "loop-vault:p10-recommended-ranges-open:v2";

function readRecommendedOpen(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(RECOMMENDED_OPEN_KEY) === "open";
  } catch {
    return false;
  }
}

function writeRecommendedOpen(open: boolean) {
  try {
    localStorage.setItem(RECOMMENDED_OPEN_KEY, open ? "open" : "closed");
  } catch {
    // Device-local only; without storage it simply starts closed next time.
  }
}

export function useRecommendedOpen(): [boolean, () => void] {
  const [open, setOpen] = useState(readRecommendedOpen);
  return [open, () => { setOpen(!open); writeRecommendedOpen(!open); }];
}

export const RECOMMENDED_SHOWN = 6;

/**
 * 「おすすめの範囲」 at the top of the right panel (P10.2 addendum 1 §2): the whole heading
 * row opens and closes it (▸／▾ on its left); the list opens right under it. The range being
 * saved is framed (aria-current); saved ones say so.
 */
export function RecommendedRanges({ candidates, open, onToggle, current, saved, onPick }: {
  candidates: readonly ProgressionBlockCandidate[];
  open: boolean;
  onToggle: () => void;
  current?: SaveRange;
  saved: ReadonlySet<string>;
  onPick: (range: SaveRange) => void;
}) {
  if (!candidates.length) return null;
  const shown = candidates.slice(0, RECOMMENDED_SHOWN);
  return (
    <section aria-label="おすすめの範囲" className="lv-cw-reco" data-open={open || undefined}>
      <button type="button" className="lv-cw-reco-head" aria-expanded={open} data-testid="correction-recommended-toggle" onClick={onToggle}>
        <ChevronRight size={16} aria-hidden="true" className="lv-cw-reco-chev" data-open={open || undefined} /> おすすめの範囲（{shown.length}）
      </button>
      <FoldDrawer open={open}><div className="lv-cw-recommend" data-testid="correction-recommended">
          {shown.map((candidate) => {
            const range = { startBar: candidate.startBar, endBar: candidate.endBar };
            return (
              <button key={candidate.id} type="button" className="lv-cw-recommend-item" aria-current={(current && rangeKey(current) === rangeKey(range)) || undefined} onClick={() => onPick(range)}>
                <b>{rangeLabel(candidate)}</b>
                <span className="lv-cw-reco-names">{candidate.chords.slice(0, 6).map((item) => displayChordLabel(item.chord.label)).join(" ")}{candidate.chords.length > 6 ? "…" : ""}</span>
                {saved.has(rangeKey(range)) ? <span className="lv-cw-saved">保存済み</span> : null}
              </button>
            );
          })}
        </div></FoldDrawer>
    </section>
  );
}

interface ProgressionSaveOptions {
  base: SavedProgressionBlock; model: CorrectionModel; range?: SaveRange; changes:number;
  onOverwrite:()=>Promise<boolean>;writing?:boolean;saveError?:string;onVersion:(name:string,range?:SaveRange)=>boolean;onDiscard:()=>void;
  /** V410-01: the card chosen in the workspace; 「このカードを元に戻す」 works on it. */
  selectedCardId?: string;
  /** V410-01: back to the saved name and notes of the chosen card (the inspector's copy moved here). */
  onResetSelected?:()=>void;
}
export function WorkspaceSaveForm(props:Parameters<typeof CaptureWorkspaceSaveForm>[0]|{progression:ProgressionSaveOptions}) {
  return 'progression' in props ? <ProgressionSaveForm options={props.progression}/> : <CaptureWorkspaceSaveForm {...props}/>;
}
/** V410-01: two rows — the state and the card's own reset, then the versions and the overwrite save. */
function ProgressionSaveForm({options:o}:{options:ProgressionSaveOptions}) {
  const [version,setVersion]=useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const saveBtn = useSaveButtonState();
  const [scope,setScope]=useState<'whole'|'range'>(o.range?'range':'whole');
  const defaultName=(range:boolean)=>range&&o.range?`${progressionName(o.base).replace(/[（(].*$/,'')}（${rangeLabel(o.range)}・別の版 1）`:`${progressionName(o.base).replace(/[（(].*$/,'')}（別の版 1）`;
  const [name,setName]=useState('');
  const openVersion=()=>{setScope(o.range?'range':'whole');setName(defaultName(Boolean(o.range)));setVersion(true);};
  const changed=changedProgressionCards(o.base,o.model);
  const selectedChanged=Boolean(o.selectedCardId&&o.onResetSelected&&changed.some(c=>c.id===o.selectedCardId));
  const dirty=o.changes>0;
  return <section className="lv-cw-save" data-mode="progression" aria-label="保存" data-testid="correction-save-form">
    {/* V430-W5: the save range's words live here, the one place that says what a save covers. */}
    <h4 className="lv-cw-h4">
      保存する範囲{" "}
      <span className="lv-cw-save-range" data-testid="correction-save-range">
        {o.range
          ? `${rangeLabel(o.range)}（${cardsInRange(o.model, o.range).length}コード）・ループもこの範囲`
          : `曲全体（${rangeLabel({ startBar: o.base.startBar ?? o.base.chords[0]?.bar ?? 1, endBar: o.base.endBar ?? Math.ceil(o.model.totalBeats / o.model.context.meter) })}）`}
      </span>
    </h4>
    <div className="lv-cw-save-state-row">
      <span className="lv-cw-save-state" data-dirty={dirty||undefined}>
        <span className="lv-cw-save-dot" aria-hidden="true" />
        {dirty && o.saveError ? <span className="lv-cw-progression-save-error" role="alert" data-testid="progression-overwrite-error">{`未保存：${o.saveError}`}</span>
          : dirty?`未保存の変更 ${o.changes} 件`:'保存済み'}
      </span>
      {selectedChanged?<button type="button" className="lv-cw-save-card-reset" data-testid="progression-reset-card" onClick={()=>o.onResetSelected?.()}>このカードを元に戻す</button>:null}
    </div>
    <div ref={actionsRef} className="lv-cw-save-actions lv-cw-save-actions-2">
      <button type="button" className="lv-cw-save-version" onClick={openVersion} disabled={o.writing}>別の版として保存</button>
      <button type="button" className="lv-cw-save-primary" data-kind={dirty?'primary':'secondary'} data-save-state={o.writing?"busy":saveBtn.state} disabled={!dirty||o.writing} onClick={()=>{void o.onOverwrite().then(saved=>{if(saved)saveBtn.succeed();});}}>
        {o.writing || saveBtn.state === "busy" ? <><span className="lv-save-spin" aria-hidden="true" /><span>保存中…</span></>
          : saveBtn.state === "done" ? <><Check aria-hidden="true" size={16} /><span>保存しました</span></>
          : "上書き保存"}
      </button>
    </div>
    {version?<Modal ariaLabel="別の版として保存" onClose={()=>setVersion(false)} panelClassName="w-full max-w-md p-5">
      <h2 className="text-xl font-semibold">別の版として保存</h2><p className="mt-3 text-sm">同じ曲の中にコピーを作ります。元の進行（{progressionName(o.base)}）はそのまま残ります。</p>
      {o.range?<fieldset className="mt-3"><legend>保存する範囲</legend>{(['whole','range'] as const).map(value=><label key={value} className="lv-cw-check"><input type="radio" name="version-scope" checked={scope===value} onChange={()=>{setScope(value);setName(defaultName(value==='range'));}}/>{value==='whole'?`この進行の全部（${o.base.startBar??o.base.chords[0]?.bar??1}〜${o.base.endBar??Math.ceil(o.model.totalBeats/o.model.context.meter)}小節）`:`選んだ範囲だけ（${rangeLabel(o.range!)}）`}</label>)}</fieldset>:null}
      <label className="lv-progression-version-name">名前<input aria-label="別の版の名前" value={name} onChange={e=>setName(e.target.value)} autoComplete="off" /></label>
      <div className="mt-4 flex justify-end gap-2"><button type="button" className="lv-cw-btn" onClick={()=>setVersion(false)}>戻る</button><button type="button" className="lv-cw-btn" data-kind="primary" disabled={!name.trim()} onClick={()=>{if(o.onVersion(name.trim(),scope==='range'?o.range:undefined))setVersion(false);}}>保存</button></div>
    </Modal>:null}
  </section>;
}
