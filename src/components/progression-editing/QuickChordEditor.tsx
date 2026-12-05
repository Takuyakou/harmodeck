import { displayChordLabel } from "../../ui/chordText";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type TransitionEvent as ReactTransitionEvent,
} from "react";
import { createPortal } from "react-dom";
import { formatChordSymbol, formatTextChordSymbol, makeChordSymbol } from "../../domain/chords";
import {
  analyzerQuickCandidates,
  chordsEqual,
  quickCandidateSelectionMetadata,
  type EditableChordSlot,
  type ProgressionEditSource,
  type QuickCandidateSelectionMetadata,
  type QuickChordCandidate,
} from "../../domain/progressionEditing";
import type { ChordSymbol } from "../../domain/types";
import {
  quickChordEditorCopy,
} from "../../i18n";
import { ArrowLeft, ArrowRight, Play, X } from "lucide-react";
import { Modal } from "../Modal";
import { Presence } from "../motion/Presence";
import "../confirmDialog.css";
import { ChordStructureEditor } from "./ChordStructureEditor";
import { HoverTip } from "../ui/HoverTip";

type QuickApplySource = Extract<
  ProgressionEditSource,
  "alternative" | "structure-editor"
>;

interface QuickChordEditorProps {
  slot: EditableChordSlot;
  anchorElement: HTMLElement;
  /** V410-01: the card's place in the progression (「3 / 8」 in the header). */
  slotIndex?: number;
  slotCount?: number;
  resetLabel?: string;
  candidates?: readonly QuickChordCandidate[];
  onPreview: (chord: ChordSymbol) => void;
  onApply: (
    chord: ChordSymbol,
    source: QuickApplySource,
    selection?: QuickCandidateSelectionMetadata,
  ) => void;
  onReset: () => void;
  onClose: () => void;
}

/** The panel's leaving motion (the CSS below uses the same 120ms). */
const EXIT_MS = 120;

export function QuickChordEditor({
  slot,
  anchorElement,
  slotIndex,
  slotCount,
  resetLabel,
  candidates: providedCandidates,
  onPreview,
  onApply,
  onReset,
  onClose,
}: QuickChordEditorProps) {
  const text = quickChordEditorCopy.ja;
  const panelRef = useRef<HTMLDivElement>(null);
  const [draftChord, setDraftChord] = useState(() => cloneChord(slot.currentChord));
  const [source, setSource] = useState<QuickApplySource>("structure-editor");
  const [selectedCandidate, setSelectedCandidate] = useState<QuickChordCandidate>();
  const [position, setPosition] = useState({ left: 8, top: 8, width: 320 });
  const [closeConfirmationOpen, setCloseConfirmationOpen] = useState(false);
  // V410-01: the panel stays drawn for its 120ms leaving motion; the caller unmounts it afterwards.
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const candidates = providedCandidates ?? analyzerQuickCandidates(slot.alternatives);
  const hasDraftChanges = !chordsEqual(draftChord, slot.currentChord);

  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    setCloseConfirmationOpen(false);
    setClosing(true);
    closeTimer.current = setTimeout(() => onCloseRef.current(), EXIT_MS);
  }, []);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useLayoutEffect(() => {
    function updatePosition() {
      const anchor = anchorElement.getBoundingClientRect();
      const panelHeight = panelRef.current?.getBoundingClientRect().height || 430;
      const width = Math.min(320, Math.max(240, window.innerWidth - 16));
      const left = Math.max(8, Math.min(anchor.left, window.innerWidth - width - 8));
      const below = anchor.bottom + 8;
      const top = below + panelHeight <= window.innerHeight - 8
        ? below
        : Math.max(8, anchor.top - panelHeight - 8);
      setPosition({ left, top, width });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchorElement]);

  useEffect(() => {
    panelRef.current?.focus();
    return () => anchorElement.focus();
  }, [anchorElement]);

  useEffect(() => {
    function handleOutsideMouseDown(event: MouseEvent) {
      if (closingRef.current || closeConfirmationOpen || panelRef.current?.contains(event.target as Node)) return;
      if (hasDraftChanges) {
        event.preventDefault();
        event.stopPropagation();
        setCloseConfirmationOpen(true);
        return;
      }
      close();
    }

    document.addEventListener("mousedown", handleOutsideMouseDown, true);
    return () => document.removeEventListener("mousedown", handleOutsideMouseDown, true);
  }, [closeConfirmationOpen, hasDraftChanges, close]);

  function requestClose() {
    if (hasDraftChanges) {
      setCloseConfirmationOpen(true);
      return;
    }
    close();
  }

  function applyAndClose() {
    const selectedIndex = selectedCandidate
      ? candidates.findIndex((candidate) => (
          candidate.normalizedKey === selectedCandidate.normalizedKey
          && candidate.primarySource === selectedCandidate.primarySource
        ))
      : -1;
    const selection = source === "alternative" && selectedCandidate && selectedIndex >= 0
      ? quickCandidateSelectionMetadata(selectedCandidate, selectedIndex, candidates.length)
      : undefined;
    if (selection) onApply(draftChord, source, selection);
    else onApply(draftChord, source);
    close();
  }

  function chooseCandidate(candidate: QuickChordCandidate) {
    setDraftChord(cloneChord(candidate.chord));
    setSource("alternative");
    setSelectedCandidate(candidate);
    onPreview(candidate.chord);
  }

  function shiftRoot(direction: -1 | 1) {
    setDraftChord((current) => {
      const next = { ...makeChordSymbol((current.root + direction + 12) % 12,
        current.quality, [...current.tensions], current.bass),
      ...(current.altered ? { altered: true as const } : {}) };
      return { ...next, label: /m\(maj[79]\)/.test(current.label)
        ? formatTextChordSymbol(next) : formatChordSymbol(next) };
    });
    setSource("structure-editor");
    setSelectedCandidate(undefined);
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (closingRef.current) return;
    if (event.key === "Escape") {
      event.preventDefault();
      requestClose();
      return;
    }
    if (event.key === "Tab") {
      trapFocus(event, panelRef.current);
      return;
    }
    if (isTextControl(event.target)) return;

    const number = Number(event.key);
    if (number >= 1 && number <= 9) {
      const candidate = candidates[number - 1];
      if (candidate) {
        event.preventDefault();
        chooseCandidate(candidate);
      }
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      onPreview(draftChord);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      shiftRoot(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      shiftRoot(1);
    } else if (event.key.toLowerCase() === "u") {
      event.preventDefault();
      onReset();
      close();
    } else if (event.key === "Enter") {
      event.preventDefault();
      applyAndClose();
    }
  }

  const panel = (presenceState: string, onTransitionEnd: (event: ReactTransitionEvent<HTMLElement>) => void) => (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={text.title}
      tabIndex={-1}
      className="lv-quick-chord fixed z-50 max-h-[calc(100vh-1rem)] overflow-y-auto outline-none"
      style={position}
      onKeyDown={handleKeyDown}
      data-quick-chord-editor
      data-presence={presenceState}
      onTransitionEnd={onTransitionEnd}
    >
      <div className="lv-quick-chord-head">
        <p className="lv-quick-chord-title">{text.title}</p>
        <div className="lv-quick-chord-head-right">
          {slotIndex !== undefined && slotCount ? (
            <span className="lv-quick-chord-pos" data-testid="quick-chord-position">{slotIndex + 1} / {slotCount}</span>
          ) : null}
          <button
            type="button"
            className="lv-quick-chord-close"
            onClick={requestClose}
            aria-label={text.close}
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      </div>

      {candidates.length > 0 ? (
        <div className="mt-4">
          <CandidateGroup
            title={text.detectionCandidates}
            candidates={candidates}
            indexes={candidates.flatMap((candidate, index) => (
              candidate.primarySource === "analyzer" ? [index] : []
            ))}
            draftChord={draftChord}
            onChoose={chooseCandidate}
          />
          <CandidateGroup
            title={text.repairSuggestions}
            candidates={candidates}
            indexes={candidates.flatMap((candidate, index) => (
              candidate.primarySource !== "analyzer" ? [index] : []
            ))}
            draftChord={draftChord}
            onChoose={chooseCandidate}
          />
          {!candidates.some((candidate) => candidate.sources.includes("authorReferenceFit")) ? (
            <p className="mt-2 text-xs leading-5 text-[var(--lv-text-muted)]" data-style-candidate-unavailable>
              {text.styleUnavailable}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="lv-quick-chord-stage">
        <button
          type="button"
          className="lv-quick-chord-arrow lv-tip-host"
          onClick={() => shiftRoot(-1)}
          aria-label={text.previousRoot}
        >
          <ArrowLeft aria-hidden="true" size={16} />
          <HoverTip>{text.previousRoot}</HoverTip>
        </button>
        <div className="lv-quick-chord-stage-main">
          <span className="lv-quick-chord-name" data-testid="quick-chord-name">{displayChordLabel(draftChord.label)}</span>
          <button
            type="button"
            className="lv-button-secondary lv-quick-chord-preview"
            onClick={() => onPreview(draftChord)}
          >
            <Play aria-hidden="true" size={16} />
            {text.preview}
          </button>
        </div>
        <button
          type="button"
          className="lv-quick-chord-arrow lv-tip-host"
          onClick={() => shiftRoot(1)}
          aria-label={text.nextRoot}
        >
          <ArrowRight aria-hidden="true" size={16} />
          <HoverTip>{text.nextRoot}</HoverTip>
        </button>
      </div>

      <ChordStructureEditor
        chord={draftChord}
        onChange={(chord) => {
          setDraftChord(chord);
          setSource("structure-editor");
          setSelectedCandidate(undefined);
        }}
      />

      <div className="lv-quick-chord-foot">
        <button
          type="button"
          className="lv-quick-chord-reset"
          onClick={() => {
            onReset();
            close();
          }}
        >
          {resetLabel ?? text.reset}
        </button>
        <button
          type="button"
          className="lv-button-primary lv-quick-chord-apply"
          onClick={applyAndClose}
        >
          {text.apply}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {createPortal(
        <Presence show={!closing} exitMs={EXIT_MS}>
          {(presence) => panel(presence.state, presence.onTransitionEnd)}
        </Presence>,
        document.body,
      )}
      {closeConfirmationOpen && !closing ? (
        <Modal
          ariaLabel={text.unsavedTitle}
          onClose={() => setCloseConfirmationOpen(false)}
          panelClassName="w-full max-w-md p-5"
          layerClassName="z-[70]"
        >
          <h2 className="text-xl font-semibold">{text.unsavedTitle}</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--lv-text-secondary)]">
            {text.unsavedDescription}
          </p>
          <div className="lv-dialog-actions">
            <button
              type="button"
              className="lv-dlg-btn lv-dlg-back"
              onClick={() => setCloseConfirmationOpen(false)}
            >
              {text.continueEditing}
            </button>
            <span className="lv-dialog-spacer" />
            <button
              type="button"
              className="lv-dlg-btn lv-dlg-danger"
              onClick={close}
            >
              {text.discardAndClose}
            </button>
            <button
              type="button"
              className="lv-dlg-btn lv-dlg-primary"
              onClick={applyAndClose}
            >
              {text.applyAndClose}
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

function CandidateGroup({
  title,
  candidates,
  indexes,
  draftChord,
  onChoose,
}: {
  title: string;
  candidates: readonly QuickChordCandidate[];
  indexes: readonly number[];
  draftChord: ChordSymbol;
  onChoose: (candidate: QuickChordCandidate) => void;
}) {
  if (indexes.length === 0) return null;
  const text = quickChordEditorCopy.ja;
  return (
    <div className="mt-3">
      <p className="text-xs text-[var(--lv-text-muted)]">{title}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {indexes.map((index) => {
          const candidate = candidates[index]!;
          const descriptions = candidate.sources.map((source) => sourceDescription(source, text));
          return (
            <button
              key={`${candidate.normalizedKey}-${index}`}
              type="button"
              data-quick-candidate
              data-candidate-source={candidate.primarySource}
              data-candidate-sources={candidate.sources.join(",")}
              className={`lv-quick-chord-candidate border px-2 py-2 text-left text-sm lv-tip-host ${draftChord.label === candidate.chord.label ? "border-teal-300 bg-teal-300/10" : "border-[var(--lv-border-strong)]"}`}
              onClick={() => onChoose(candidate)}
            >
              {index < 9 ? <span className="mr-1 text-[var(--lv-text-muted)]">{index + 1}</span> : null}
              {displayChordLabel(candidate.chord.label)}
              <span className="ml-2 text-[10px] text-teal-200">
                {candidate.sources.map((source) => sourceLabel(source, text)).join("+")}
              </span>
              <HoverTip>{descriptions.join(" / ")}</HoverTip>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function sourceLabel(
  source: QuickChordCandidate["primarySource"],
  text: typeof quickChordEditorCopy.ja,
): string {
  if (source === "smoothConnection") return text.smoothSource;
  if (source === "authorReferenceFit") return text.styleSource;
  if (source === "harmonicContext") return text.contextSource;
  return text.analyzerSource;
}

function sourceDescription(
  source: QuickChordCandidate["primarySource"],
  text: typeof quickChordEditorCopy.ja,
): string {
  if (source === "smoothConnection") return text.smoothDescription;
  if (source === "authorReferenceFit") return text.styleDescription;
  if (source === "harmonicContext") return text.contextDescription;
  return text.analyzerDescription;
}

function cloneChord(chord: ChordSymbol): ChordSymbol {
  return { ...chord, tensions: [...chord.tensions] };
}

function isTextControl(target: EventTarget): boolean {
  return target instanceof HTMLInputElement
    || target instanceof HTMLSelectElement
    || target instanceof HTMLTextAreaElement;
}

function trapFocus(
  event: ReactKeyboardEvent<HTMLDivElement>,
  panel: HTMLDivElement | null,
) {
  if (!panel) return;
  const controls = [...panel.querySelectorAll<HTMLElement>(
    "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
  )];
  if (controls.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }
  const activeIndex = controls.indexOf(document.activeElement as HTMLElement);
  const nextIndex = event.shiftKey
    ? (activeIndex <= 0 ? controls.length - 1 : activeIndex - 1)
    : (activeIndex < 0 || activeIndex === controls.length - 1 ? 0 : activeIndex + 1);
  event.preventDefault();
  controls[nextIndex]?.focus();
}
