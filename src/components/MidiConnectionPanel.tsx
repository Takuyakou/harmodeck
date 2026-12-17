import { useEffect, useId, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useStore } from "zustand";
import { connectionController } from "../liveMidi/connectionController";
import { MIDI_PANEL_HEADING, type MidiConnectionKind } from "../liveMidi/connectionView";
import { defaultLiveMidiStore } from "../liveMidi/defaultLiveMidiStore";
import { resolvePreferredInput } from "../liveMidi/deviceSelection";
import { closeMidiPanel, midiPanelStore, openMidiPanel } from "../liveMidi/midiPanel";
import { useMidiConnection } from "../liveMidi/useMidiConnection";
import { ChevronDown, ChevronLeft, Piano, SlidersHorizontal, X } from "lucide-react";
import { HoverTip, Select, Switch } from "./ui";
import { Presence, type PresenceRender } from "./motion/Presence";
import { MidiInputMonitor } from "./MidiInputMonitor";
import { RefreshIcon } from "./icons";

const STATUS: Record<MidiConnectionKind, string> = {
  ...MIDI_PANEL_HEADING, connected: "接続中", connecting: "接続中…", off: "未接続",
  searching: "検出中…", lost: "接続切れ", missing: "機器なし", "no-device": "機器なし", error: "接続エラー",
};

const DESCRIPTION: Record<MidiConnectionKind, string> = {
  off: "「接続」を押すと、選んだ機器につなぎます",
  connected: "",
  connecting: "しばらくお待ちください",
  error: "",
  searching: "しばらくお待ちください",
  lost: "USB をつなぎ直すと、自動でもう一度つなぎます",
  missing: "前回の機器をつなぐと、自動で接続します",
  "no-device": "USB でつなぐと、自動で見つけます",
  choose: "使う機器を選ぶと接続します",
};

export function MidiConnectionButton({ openSettings }: { openSettings: () => void }) {
  const view = useMidiConnection();
  const open = useStore(midiPanelStore, (state) => state.open);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="lv-midi-anchor">
      <button
        ref={buttonRef}
        type="button"
        className="lv-midi-chip lv-tip-host"
        data-midi-kind={view.kind}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`MIDI 入力：${view.label}`}
        onClick={() => (open ? closeMidiPanel() : openMidiPanel(buttonRef.current ?? undefined))}
      >
        <span className="lv-midi-dot" aria-hidden="true" />
        <svg className="lv-midi-symbol" width="18" height="16" viewBox="0 0 20 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
          <rect x="1" y="1.5" width="18" height="13" rx="1.5"/>
          <path d="M7 7v7m6-7v7M6 2v5h2V2m4 0v5h2V2"/>
        </svg>
        <span className="lv-midi-label">{view.label}</span>
        <ChevronDown aria-hidden="true" className="lv-midi-chevron" size={16} />
        {!open && <HoverTip>{`MIDI 入力・${view.label}`}</HoverTip>}
      </button>
      <Presence show={open} exitMs={135}>
        {presence => <MidiConnectionPanel anchor={buttonRef} open={open} presence={presence} openSettings={openSettings} />}
      </Presence>
    </div>
  );
}

function MidiConnectionPanel({ anchor, open, presence, openSettings }: {
  open: boolean;
  presence: PresenceRender;
  anchor: RefObject<HTMLButtonElement>;
  openSettings: () => void;
}) {
  const view = useMidiConnection();
  const devices = useStore(defaultLiveMidiStore, (state) => state.devices);
  const preferred = useStore(defaultLiveMidiStore, (state) => state.preferences.preferredInput);
  const autoConnect = useStore(connectionController.state, (state) => state.autoConnect);
  const panelRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState<"main" | "details" | "back">("main");
  const details = page === "details";
  const [refreshing, setRefreshing] = useState(false);
  const detailButton = useRef<HTMLButtonElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const alwaysOnTop = useStore(defaultLiveMidiStore, state => state.preferences.alwaysOnTop ?? true);
  const autoId = useId();
  const deviceLabel = "使う機器";
  const found = resolvePreferredInput(devices, preferred);
  const missingPreferred = Boolean(preferred && !found);
  const kind = view.kind;

  // Measure the unscaled panel. Its top marker and motion pivot follow the
  // actual trigger even when the window edge forces the panel sideways.
  useLayoutEffect(() => {
    const button = anchor.current;
    const panel = panelRef.current;
    if (!button || !panel || !open) return;
    const place = () => {
      const box = button.getBoundingClientRect();
      const pivot = box.left + box.width / 2;
      const ideal = box.width < 75 ? pivot - 58 : box.left - 10;
      const left = Math.max(8, Math.min(ideal, document.documentElement.clientWidth - panel.offsetWidth - 8));
      panel.style.left = (left - box.left) + "px";
      panel.style.setProperty("--midi-pivot", (pivot - left) + "px");
      panel.style.maxHeight = Math.max(120, window.innerHeight - box.bottom - 18) + "px";
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place);
    observer?.observe(button);
    observer?.observe(panel);
    const toolbar = button.closest("[data-global-actions]");
    if (toolbar) observer?.observe(toolbar);
    window.addEventListener("resize", place);
    return () => { observer?.disconnect(); window.removeEventListener("resize", place); };
  }, [anchor, open]);

  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current!;
    const opener = midiPanelStore.getState().opener ?? anchor.current;
    setPage("main");
    panel.focus({ preventScroll: true });
    void connectionController.refreshDevices();
    return () => {
      if (panel.contains(document.activeElement) || document.activeElement === document.body) {
        (opener?.isConnected ? opener : anchor.current)?.focus({ preventScroll: true });
      }
    };
  }, [anchor, open]);

  function back() {
    returning.current = true;
    setPage("back");
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (panelRef.current?.querySelector('select[aria-expanded="true"]')) return;
      event.stopPropagation();
      event.preventDefault();
      if (details) back();
      else closeMidiPanel();
    };
    const outside = (event: Event) => {
      const node = event.target as Node;
      const panel = panelRef.current;
      if (panel?.contains(node) || anchor.current?.contains(node)) return;
      // The common device menu is rendered in a portal.
      const menuId = panel?.querySelector("select")?.getAttribute("aria-controls");
      if (menuId && document.getElementById(menuId)?.contains(node)) return;
      closeMidiPanel();
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside);
    };
  }, [anchor, open, details]);

  useLayoutEffect(() => {
    if (details) backButton.current?.focus({ preventScroll: true });
    else if (returning.current && open) {
      returning.current = false;
      detailButton.current?.focus({ preventScroll: true });
    }
  }, [details, open]);

  const disconnected = kind === "off" || kind === "error";
  const action = kind === "connected" ? "切断" : kind === "off" ? "接続" :
    kind === "error" ? "もう一度試す" : kind === "connecting" ? "中止" : "接続待ちを停止";
  const changeConnection = () => {
    if (kind === "off") void connectionController.connect();
    else if (kind === "error") void connectionController.retry();
    else void connectionController.disconnect();
  };
  const status = <span className="lv-midi-state" role="status">
    <span className="lv-midi-dot" data-midi-kind={kind} aria-hidden="true" />{STATUS[kind]}
  </span>;
  return (
    <div ref={panelRef} className="lv-midi-panel" role="dialog" tabIndex={-1} aria-label="MIDI 接続"
      data-testid="midi-panel" data-midi-kind={kind} data-presence={presence.state}
      onTransitionEnd={presence.onTransitionEnd} {...(!open ? { inert: "", "aria-hidden": true } : {})}>
      <div className="lv-midi-panel-head">
        {details && <button className="lv-midi-icon" type="button" ref={backButton} aria-label="戻る" onClick={back}>
          <ChevronLeft size={16} aria-hidden="true" /></button>}
        <h2>{details ? "MIDI 入力の設定" : "MIDI 入力"}</h2>
        {!details && status}
        <button className="lv-midi-icon" type="button" aria-label="閉じる" onClick={closeMidiPanel}><X size={16} aria-hidden="true" /></button>
      </div>
      <div key={page} className="lv-midi-page" data-slide={page !== "main"} data-details={details}>
        {details ? <div className="lv-midi-summary"><strong>{view.deviceName ?? found?.name ?? "MIDI 入力"}</strong>{status}</div> :
          <div className="lv-midi-panel-device">
            <div className="lv-midi-picker">
              <Piano aria-hidden="true" size={20} />
              <Select aria-label={deviceLabel} value={found?.backendId ?? (missingPreferred ? "__missing__" : "")}
                onChange={(event) => {
                  if (event.target.value && event.target.value !== "__missing__") void connectionController.chooseDevice(event.target.value);
                }}>
                {!found && !missingPreferred ? <option value="">{devices.length === 0 ? "機器がありません" : "選んでください"}</option> : null}
                {missingPreferred && preferred ? <option value="__missing__" disabled>{preferred.name}（見つかりません）</option> : null}
                {devices.map(device => <option key={device.backendId} value={device.backendId}>{device.name}</option>)}
              </Select>
            </div>
            <button type="button" className="lv-midi-icon lv-midi-panel-refresh lv-tip-host" aria-label="再検出"
              aria-busy={refreshing} onClick={async () => {
                if (refreshing) return;
                setRefreshing(true);
                try { await connectionController.refreshDevices(); } finally { setRefreshing(false); }
              }}>
              <RefreshIcon size={16} /><HoverTip placement="top" end>再検出</HoverTip>
            </button>
          </div>}
        {kind === "connected" ? <MidiInputMonitor full={details} /> :
          <p className="lv-midi-hint" role={kind === "error" ? "alert" : undefined}>
            {kind === "error" ? "ほかのアプリがこの機器を使っている可能性があります。" : DESCRIPTION[kind]}
            {kind === "lost" && "。ほかの機器も選べます。"}
          </p>}
        <div className="lv-midi-panel-auto">
          <span id={autoId}>起動時に自動接続</span>
          <Switch checked={autoConnect} onChange={checked => connectionController.setAutoConnect(checked)} aria-labelledby={autoId} />
        </div>
        {details && <div className="lv-midi-panel-auto">
          <span>Live MIDI を最前面に表示 <small>次回から</small></span>
          <Switch label="Live MIDI を最前面に表示" checked={alwaysOnTop}
            onChange={checked => defaultLiveMidiStore.getState().setAlwaysOnTop(checked)} />
        </div>}
        <div className="lv-midi-panel-footer">
          {details ? <button type="button" onClick={() => { closeMidiPanel(); openSettings(); }}>
            <SlidersHorizontal size={16} aria-hidden="true" />すべてのMIDI設定を開く
          </button> : <>
            <button type="button" ref={detailButton} aria-label="詳しい設定を開く" onClick={() => setPage("details")}>
              <SlidersHorizontal size={16} aria-hidden="true" />詳しい設定
            </button>
            <span className="lv-midi-panel-actions"><button type="button" data-connect={disconnected}
              onClick={changeConnection}>{action}</button></span>
          </>}
        </div>
      </div>
    </div>
  );
}
