import bassSleeve from "../../../components/sleeves/bass.svg";
import { Search, X } from "lucide-react";
import { noteName } from "./noteName";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, IconButton, SegmentedControl, Popover } from "../../../components/ui";
import { Modal } from "../../../components/Modal";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { previewMidiNotes, stopPreview } from "../../../audio/chordPreview";
import { inspectMidiBass, buildMidiBassSong, type MidiBassImport } from "./import";
import { createMidiBassLibraryRepository } from "./library";
import { bestMidiBassAttempt, type MidiBassLibrary, type MidiBassSong } from "./model";
import type { DegreeUiSettings } from "../ui/BassPracticeView";
import { AlbumCover } from "../ui/BassPracticeHome";
import { MidiBassPractice } from "./PracticeView";
function MidiBassSongArt({ song }: { readonly song: MidiBassSong }) {
  const notes = song.bass.slice(0, 80);
  const highest = Math.max(...notes.map((note) => note.pitch));
  const lowest = Math.min(...notes.map((note) => note.pitch));
  const spread = Math.max(12, highest - lowest);
  return <span className="bass-song-art">
    <svg viewBox="0 0 240 40" preserveAspectRatio="none" role="img" aria-label="ベースの音の輪郭">
      <path className="bass-song-staff" d="M0 9H240 M0 19H240 M0 29H240" />
      {notes.map((note, index) => <rect key={index} className="bass-song-note"
        x={note.startBeat / song.lengthBeats * 238 + 1}
        y={34 - (note.pitch - lowest) / spread * 29}
        width={Math.max(2, note.durationBeats / song.lengthBeats * 238)} height={3} />)}
      <path className="bass-song-scan" d="M1 0V40" aria-hidden="true" />
    </svg>
  </span>;
}

type Dropped = { name: string; input: MidiBassImport };
export function MidiBassLibraryView({instrument, active=true, dropped, clearDrop, lockDrop, resumeSong, didResume}:{
  resumeSong?:string; didResume?:(id:undefined)=>void;
  instrument:DegreeUiSettings; active?:boolean; dropped?:Dropped; clearDrop?:()=>void; lockDrop?:(v:boolean)=>void;
}) {
  const repository=useMemo(createMidiBassLibraryRepository,[]);
  const saving=useRef(false);const importButton=useRef<HTMLButtonElement>(null);
  const limit = 200;
  const [library,setLibrary]=useState<MidiBassLibrary>(); const [error,setError]=useState<string>(); const [selected,setSelected]=useState<string>();
  const [search,setSearch]=useState("");const [favorites,setFavorites]=useState(false);const [importing,setImporting]=useState(false);const [busy,setBusy]=useState(false);
  const [menuSong, setMenuSong] = useState<string>();
  const [deleteSongId, setDeleteSongId] = useState<string>();
  useEffect(()=>{let live=true;repository.load().then(f=>{if(live){setLibrary(f);setError(repository.recoveryNotice);}}).catch(()=>{if(live)setError("ライブラリを読み込めませんでした。元データを保持しているため、この画面では保存しません。");});return()=>{live=false;stopPreview();};},[repository]);
  const save=async(next:MidiBassLibrary)=>{if(saving.current)throw new Error("保存中です");saving.current=true;setBusy(true);try{const result=await repository.save(next);setLibrary(result);return result;}catch{setError("保存できませんでした。前のライブラリを保持しています。");throw new Error("保存できませんでした");}finally{saving.current=false;setBusy(false);}};
  const replaceSong=async(song:MidiBassSong)=>{if(library)await save({...library,songs:library.songs.map(s=>s.id===song.id?song:s)});};
  const [highlight,setHighlight] = useState<string>();
  useEffect(()=>{
    if (!active) { stopPreview(); return; }
    if (resumeSong && library) {
      if (library.songs.some(s=>s.id===resumeSong)) setSelected(resumeSong);
      didResume?.(undefined);
    }
  },[active, resumeSong, library, didResume]);
  const song=library?.songs.find(s=>s.id===selected);
  const deleteSong = library?.songs.find((entry) => entry.id === deleteSongId);
  const confirmDeleteSong = async () => {
    if (!library || !deleteSong || saving.current) return;
    try {
      await save({ ...library, songs: library.songs.filter((entry) => entry.id !== deleteSong.id) });
      if (library.songs.length === 1) {
        setSearch("");
        setFavorites(false);
      }
      // The operation trigger belongs to the removed row. Move focus to the remaining library controls.
      requestAnimationFrame(() => importButton.current?.focus());
    } catch { /* save already shows the failure and retains the prior library */ }
    finally { setDeleteSongId(undefined); }
  };
  const count = library?.songs.length ?? 0;
  const atLimit = count >= limit;
  const shownSongs = library?.songs.filter((song) => (!favorites || song.favorite) && song.title.includes(search))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || (b.lastPracticedAt ?? b.createdAt).localeCompare(a.lastPracticedAt ?? a.createdAt)) ?? [];

  const focus = shownSongs.find(s=>s.id===highlight) ?? shownSongs[0];
  const preview = (entry:MidiBassSong) => void previewMidiNotes(entry.bass.slice(0,32)
    .map(note=>({...note,pitch:note.pitch+entry.transposeOctaves*12})),entry.bpm,"freepats-finger-bass");
  const [recording, setRecording] = useState(false);
  useEffect(() => {
    lockDrop?.(busy || recording || importing || !!deleteSong || atLimit || !!menuSong);
    return () => lockDrop?.(false);
  }, [busy, recording, importing, deleteSong, atLimit, menuSong, lockDrop]);
  useEffect(() => {
    if (!dropped) return;
    stopPreview();
    if (atLimit || error && !library) {
      setError(atLimit ? "曲が上限に達しています。空きを作ってからお試しください。" : error);
      clearDrop?.();
    }
  }, [dropped, atLimit, error, library, clearDrop]);
  const dialog = (importing || dropped) && library && !atLimit && active ?
    <MidiBassImportDialog dropped={dropped} stringCount={instrument.stringCount} busy={busy}
      onCancel={()=>{stopPreview();clearDrop?.();setImporting(false);requestAnimationFrame(()=>importButton.current?.focus());}}
      onSave={async s=>{await save({...library,songs:[...library.songs,s]});stopPreview();clearDrop?.();setImporting(false);setSelected(s.id);}} /> : null;
  if(song&&library)return <>{dialog}<MidiBassPractice key={song.id} active={active && !dialog} onRecording={setRecording} song={song} settings={library.settings} instrument={instrument} onBack={()=>setSelected(undefined)} onSongChange={replaceSong} onSettingsChange={async(settings)=>{await save({...library,settings});}} /></>;
  if (library && count === 0) return (
    <div className="bs-empty-library" data-testid="midi-bass-library">
      {error && <p role="alert">{error}</p>}
      <section className="bs-empty">
        <div className="bs-sleeve" aria-hidden="true">
          <div className="hd-disc"><i /></div>
          <img src={bassSleeve} alt="" draggable={false} />
        </div>
        <div className="bs-empty-copy">
          <span aria-hidden="true">BASSLINES&emsp;/&emsp;SIDE A</span>
          <h2>MIDI のベースライン</h2>
          <p>お手本を聴いて、ベースで弾く。<br />録音した演奏を、ひと音ずつ確かめられます。</p>
          <Button variant="secondary" ref={importButton} disabled={busy} onClick={() => setImporting(true)}>
            ＋ MIDI を読み込む
          </Button>
          <small>この画面にファイルをドロップしても読み込めます</small>
        </div>
      </section>
      {dialog}
    </div>
  );
  return <div className="h-full space-y-4 overflow-y-auto" data-testid="midi-bass-library">
    <div className="bass-echo-task bass-library-heading flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">MIDI のベースライン</h2><p className="text-sm text-[var(--lv-text-secondary)]">MIDIのお手本を聴いて、ベースで弾いた録音を1音ずつ確かめます。</p></div><Button variant="secondary" disabled={!library||busy||atLimit} ref={importButton} onClick={()=>setImporting(true)}>＋ MIDI を読み込む</Button></div>
    {error?<p role="alert">{error}</p>:null}
    {atLimit ? <p role="status">曲は {count} / {limit} 件です。新しく読み込むには、使わない曲を削除してください。残した録音は消えません。</p> : null}
    <div className="flex flex-wrap gap-3"><div className="bass-search"><Search size={16} aria-hidden="true" /><input className="bass-input" aria-label="曲名で探す" placeholder="曲名で探す" value={search} onChange={e=>setSearch(e.target.value)} autoComplete="off" /></div><SegmentedControl className="bass-library-filter" label="一覧の表示" value={favorites?"favorites":"all"} options={[{value:"all",label:`すべて（${library?.songs.length??0}）`},{value:"favorites",label:`★ お気に入り（${library?.songs.filter(s=>s.favorite).length??0}）`}]} onChange={v=>setFavorites(v==="favorites")} /></div>
    {!library && !error && <p role="status">ライブラリを読み込んでいます</p>}
    {library && library.songs.length > 0 && shownSongs.length === 0 ? <p role="status">一致する曲はありません。</p> : null}
    <div className="bs-collection"><div className="bass-library-grid bass-song-list">{shownSongs.map((entry) => {
      const best = bestMidiBassAttempt(entry);
      const open = () => { stopPreview(); setSelected(entry.id); };
      return <article className="bass-song" data-testid="midi-bass-song" key={entry.id}
        data-selected={entry.id===focus?.id} onFocus={()=>setHighlight(entry.id)} onClick={()=>setHighlight(entry.id)}>
        <AlbumCover id={entry.id} />
        <div className="bass-song-info">
          <button type="button" className="bass-song-title" onClick={open}>{entry.title}</button>
          <p>{Math.ceil(entry.lengthBeats / 4)} 小節 · {entry.bpm} BPM · 4/4 · 最後の練習：{entry.lastPracticedAt ? new Date(entry.lastPracticedAt).toLocaleDateString("ja-JP") : "—"}</p>
          <p className="bs-best">いちばん良かった：{best ? `${best.window.startBar}〜${best.window.startBar + best.window.bars - 1}小節 ${best.counts.correct}/${best.counts.total} 合いました` : "まだ記録がありません"}</p>
        </div>

        <div className="bass-song-actions">
          <IconButton label={`${entry.title} お気に入り`} aria-pressed={entry.favorite} disabled={busy} size="sm"
            onClick={() => void replaceSong({ ...entry, favorite: !entry.favorite }).catch(() => undefined)}>{entry.favorite ? "★" : "☆"}</IconButton>
          <Button variant="secondary" size="sm" onClick={open}>練習する</Button>
          <IconButton label={`${entry.title} を試聴`} size="sm" onClick={() => preview(entry)}>▶</IconButton>
          <Popover className="bass-midi-rename-menu" label={`${entry.title} 操作`} open={menuSong === entry.id}
            onOpenChange={(open) => setMenuSong((current) => open ? entry.id : current === entry.id ? undefined : current)}
            trigger={(props) => <IconButton {...props} label={`${entry.title} 操作`} size="sm">⋯</IconButton>}>
            <form onSubmit={(event) => {
              event.preventDefault();
              const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
              if (title) void replaceSong({ ...entry, title }).catch(() => undefined);
            }}>
              <label>名前を変える<input className="bass-input w-full" name="title" aria-label="新しい曲名" defaultValue={entry.title} maxLength={120} required autoComplete="off" /></label>
              <Button type="submit" size="sm" disabled={busy}>変更</Button>
            </form>
            <Button size="sm" variant="danger" disabled={busy} onClick={(event) => {
              // Keep a stable return target after the menu closes and the shared modal takes focus.
              event.currentTarget.closest(".lv-popover-anchor")?.querySelector<HTMLButtonElement>("button[aria-controls]")?.focus();
              setMenuSong(undefined);
              setDeleteSongId(entry.id);
            }}>削除</Button>
          </Popover>
        </div>
      </article>;
    })}</div>
    {focus && <aside className="bs-details">
      <AlbumCover id={focus.id}/>
      <small>BASSLINES&emsp;/&emsp;{String(shownSongs.indexOf(focus)+1).padStart(2,"0")}</small>
      <h2>{focus.title}</h2>
      <p>{Math.round(focus.bpm)} BPM&emsp;·&emsp;{Math.ceil(focus.lengthBeats/4)} 小節{focus.drums?.length ? "　·　ドラムあり" : ""}</p>
      <MidiBassSongArt song={focus}/>
      {focus.attempts[0] && <p>前回&emsp;{focus.attempts[0].window.startBar} 小節から</p>}
      <div><Button size="sm" onClick={()=>preview(focus)}>試聴</Button>
        <Button size="sm" onClick={()=>{stopPreview();setSelected(focus.id);}}>{focus.attempts.length?"続きから弾く":"練習を始める"}</Button></div>
    </aside>}</div>
    <ConfirmDialog open={deleteSong !== undefined} title="曲を削除" tone="danger"
      description={deleteSong ? `「${deleteSong.title}」の曲と判定記録を削除します。残した録音は削除しません。` : ""}
      cancelLabel="取り消す" confirmLabel="削除" busy={busy}
      onCancel={() => setDeleteSongId(undefined)} onConfirm={() => void confirmDeleteSong()} />
    {dialog}
  </div>;
}
function MidiBassImportDialog({ stringCount, busy, onCancel, onSave, dropped }: {
  dropped?: Dropped;
  stringCount: 4 | 5; busy: boolean; onCancel: () => void; onSave: (song: MidiBassSong) => Promise<void>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFile = useRef<HTMLButtonElement>(null);
  const readGeneration = useRef(0);
  const [fileName, setFileName] = useState("");
  const [input, setInput] = useState<MidiBassImport>();
  const [bass, setBass] = useState(-1);
  const [accompaniment, setAccompaniment] = useState<number[]>([]);
  const [title, setTitle] = useState("");
  const [transpose, setTranspose] = useState<0 | 1>(0);
  const [error, setError] = useState<string>();
  const [reading, setReading] = useState(false);
  const lowLimit = stringCount === 4 ? 28 : 23;

  useEffect(() => () => { readGeneration.current += 1; }, []);

  function accept(name: string, data: MidiBassImport) {
    const track = data.tracks.find(option => option.index === data.selectedBass);
    setInput(data);
    setFileName(name);
    setTitle(name.replace(/\.midi?$/i, ""));
    setAccompaniment(data.tracks.filter(option => option.index !== data.selectedBass && ["和音", "メロディ", "ドラム"].includes(option.role)).map(option => option.index));
    setBass(data.selectedBass);
    setTranspose(track && track.min < lowLimit ? 1 : 0);
  }
  useEffect(() => { if (dropped) accept(dropped.name, dropped.input); }, [dropped]);

  const readFile = async (file: File) => {
    const generation = ++readGeneration.current;
    stopPreview();
    setInput(undefined);
    setFileName(file.name);
    setError(undefined);
    setReading(true);
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("MIDI は2MBまで読み込めます。");
      const bytes = await file.arrayBuffer();
      if (readGeneration.current !== generation) return;
      accept(file.name, inspectMidiBass(new Uint8Array(bytes)));
    } catch (caught) {
      if (readGeneration.current === generation) setError(caught instanceof Error ? caught.message : "MIDIを読み込めませんでした。");
    } finally {
      if (readGeneration.current === generation) setReading(false);
    }
  };

  const track = input?.tracks.find((option) => option.index === bass);
  const needsUp = track !== undefined && track.min < lowLimit;
  const chooseBass = (next: number) => {
    const previous = input?.tracks.find((option) => option.index === bass);
    const candidate = input?.tracks.find((option) => option.index === next);
    setBass(next);
    setAccompaniment((current) => [...new Set([
      ...current.filter((index) => index !== next),
      ...(previous && previous.index !== next && ["和音", "メロディ"].includes(previous.role) ? [previous.index] : []),
    ])]);
    setTranspose(candidate && candidate.min < lowLimit ? 1 : 0);
  };
  const { draft, validation } = useMemo((): { draft?: MidiBassSong; validation?: string } => {
    if (!input) return {};
    try { return { draft: buildMidiBassSong(input, bass, accompaniment, title || "練習曲", stringCount, transpose) }; }
    catch (caught) { return { validation: caught instanceof Error ? caught.message : "読み込めません" }; }
  }, [input, bass, accompaniment, title, stringCount, transpose]);

  const bpm = input?.song.tempoChanges?.[0]?.bpm ?? 120;
  const previewTrack = (index: number) => {
    if (!input) return;
    const ppq = input.song.ticksPerBeat;
    void previewMidiNotes(input.song.notes.filter((note) => note.trackIndex === index).slice(0, 64)
      .map((note) => ({ pitch: note.pitch, startBeat: note.startTick / ppq, durationBeats: note.durationTick / ppq, velocity: note.velocity })),
    bpm, index === bass ? "freepats-finger-bass" : "electric-piano");
  };

  return <Modal ariaLabelledBy="bass-midi-import-title" initialFocusRef={chooseFile}
    panelClassName="bass-import-dialog" closeOnBackdrop={!busy} onClose={() => { if (!busy) onCancel(); }}>
      <header className="bass-import-head">
        <div className="bass-import-heading">
          <h2 id="bass-midi-import-title">MIDI を読み込む</h2>
          <IconButton size="sm" label="読み込みを閉じる" disabled={busy} onClick={onCancel}><X size={15} /></IconButton>
        </div>
        <div className="bass-import-file">
          <Button ref={chooseFile} disabled={busy} onClick={() => fileInput.current?.click()}>ファイルを選ぶ</Button>
          {fileName ? <span>{fileName}{input ? ` · ${input.tracks.length}トラック · ${input.song.totalBars}小節 · ${bpm} BPM · 4/4` : ""}</span>
            : <span>ベースを含む 4/4 の MIDI を選んでください。</span>}
          <input ref={fileInput} hidden type="file" accept=".mid,.midi" aria-label="MIDIファイル" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void readFile(file);
          }} />
        </div>
      </header>
      <div className="bass-import-body">
        {reading ? <p role="status">MIDI を読み込んでいます…</p> : null}
        {error ? <p role="alert">{error}</p> : null}
        {input ? <>
          <h3>ベースを 1 つ選び、必要な伴奏にチェックを入れる</h3>
          <div className="bass-import-tracks">
            <table>
              <thead><tr>{["ベース", "伴奏", "トラック", "音の数・音域", "見立て", "試聴"].map((text) => <th scope="col" key={text}>{text}</th>)}</tr></thead>
              <tbody>{input.tracks.map((option) => <tr key={option.index} data-bass={bass === option.index || undefined}>
                <td><input type="radio" name="bass-track" aria-label={`ベース ${option.label}`} disabled={busy || option.drum}
                  checked={bass === option.index} onChange={() => chooseBass(option.index)} /></td>
                <td><input type="checkbox" aria-label={`伴奏 ${option.label}`} className="bass-import-accompaniment"
                  disabled={busy || bass === option.index} checked={accompaniment.includes(option.index)}
                  onChange={(event) => setAccompaniment((current) => event.target.checked ? [...current, option.index] : current.filter((index) => index !== option.index))} /></td>
                <th scope="row">{option.index + 1} · {option.label}</th>
                <td>{option.count} · {noteName(option.min)}〜{noteName(option.max)}</td>
                <td>{option.role}</td>
                <td><IconButton label={`${option.label} 試聴`} size="sm" disabled={busy || option.drum} onClick={() => previewTrack(option.index)}>▶</IconButton></td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="text-[var(--lv-success)]">✓ 4/4 {draft?.importFacts.mergedSimultaneousNotes ? ` · 同時の音を ${draft.importFacts.mergedSimultaneousNotes} 個まとめました` : " · ベースは単音"}</p>
          {input.tempoChanges ? <p className="text-[var(--lv-warning)]">テンポの変化が {input.tempoChanges} か所あります。最初のテンポ {bpm} BPM で練習します。</p> : null}
          <div className="bass-import-options">
            <section aria-label="ベースの音域">
              <h3>ベースの音域</h3>
              <p data-testid="bass-import-range">{track
                ? `元の音域 ${noteName(track.min)}〜${noteName(track.max)} · ${stringCount}弦の最低音 ${noteName(lowLimit)}`
                : "ベースを選んでください。"}</p>
              {needsUp ? <label><input type="checkbox" disabled={busy} checked={transpose === 1} onChange={(event) => setTranspose(event.target.checked ? 1 : 0)} />1オクターブ上げて練習する</label> : null}
              {needsUp && transpose === 0 ? <p role="status" className="text-[var(--lv-warning)]">{stringCount} 弦の最低音 {noteName(lowLimit)} より低い音があります。</p> : null}
              {needsUp && transpose === 1 && draft ? <p data-testid="bass-import-practice-range">練習する音域 {noteName(track.min + 12)}〜{noteName(track.max + 12)}</p> : null}
            </section>
            <label className="bass-import-name">曲名<input className="bass-input" aria-label="曲名" disabled={busy} value={title} maxLength={120}
              onChange={(event) => setTitle(event.target.value)} autoComplete="off" /></label>
          </div>
          {validation ? <p role="alert">{validation}</p> : null}
        </> : null}
      </div>
      <footer className="bass-import-actions">
        <p>選んだトラックの音（高さ・長さ・タイミング）とテンポだけを保存します。元の MIDI と Deck には変更を加えません。</p>
        <div><Button disabled={busy} onClick={onCancel}>やめる</Button><Button variant="primary" disabled={!draft || !title.trim() || (needsUp && transpose === 0) || busy || reading}
          onClick={() => { if (draft) void onSave(draft).catch(() => setError("保存できませんでした。")); }}>保存して練習する</Button></div>
      </footer>
  </Modal>;
}
