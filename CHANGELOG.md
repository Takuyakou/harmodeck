# Changelog

## 5.1.1 - 2026-12-21

- Enlarged the Voicing Loop keyboard and placed voicing controls beside the note source. Fixed duplicate attacks when jumping between chords and corrected progress for looped passages.
- Improved MIDI import and export checks, Live MIDI device refresh, Song Practice progress storage and Deck recovery with unsaved edits.
- Fixed wrapping in dense ear practice results and aligned accessible names with visible controls. See the [release notes](docs/release/v5.1.1/release-notes.md).

## 5.1.0 - 2026-12-19

- **Deck and practice menus**. Filter the library, audition a passage and open the same progression in Voicing Loop or Chord Dojo. The selected range stays visible beside the list.
- **Chord Dojo**. Start a chord response or sight-reading session from the home screen. Chord prompts can sound once per question (off by default). Three daily warmups now have their own covers and completion marks. The ten-triad warmup starts with two round trips and separates the hands.
- **Song Practice**. Reopen imported MIDI files from the song list, mark favorites and track mastery by passage. The local database upgrades to version 2. Keep source MIDI files before returning to an older app.
- **Bass Practice**. Import MIDI bass lines and compare a recorded take with the reference, one note at a time.
- **Controls and reliability**. Updated MIDI drop feedback, theme colors, startup and record motion. Improved input, import and save handling. See the [release notes](docs/release/v5.1.0/release-notes.md).

## 5.0.0 - 2026-12-17

- **Redesign**: every screen was redrawn. Home picks songs and practice from records and sleeves; the Deck list, Chord Dojo, Harmony Lab, Voicing Loop and Bass Practice were reworked; four colour schemes (Moss, Mono, Rose, Paper); on narrow windows the top menu turns into icons; new app icon and installer images.
- **Song Practice**: open or drop a MIDI file, assign the left and right parts and choose the bars. おまかせ listens, checks each hand, then plays both; 手動 lets you choose the hand and speed. Staff, falling roll and keyboard show fingering suggestions (not scored); 楽譜を開く shows the score alone and follows playback.
- **Controls**: the MIDI input display and the preview/stop controls were tidied.
- **Data**: v4.5.0 data opens as-is (no `fileVersion` change). Two new storage keys: `loop-vault:app-skin:v1` (colour scheme) and `loop-vault:vault-folder-order:v1` (Deck folder order). See [release notes](docs/release/v5.0.0/release-notes.md).

## 4.5.0 - 2026-12-13

- **Harmony Lab**: the ten-triad and 24-key loop models play legato at the common BPM (the button turns into stop, and the sounding keys and card light together); the card rows slide in when the key changes; the keyboard matches the circle of fifths' size, with the chord (beat), note names and both hands' fingering just above it; listening to a card keeps the practice position and shows the two apart; the 24-key loop's keys show large finger numbers in the hand's colour, one number for a repeated finger on the same key; the menu's 前回のつづき is the shared 続きから band (Enter continues), the three key rows share one size and position, and the 24-key loop's corner reads 今日の1キー.
- **Voicing Loop**: the playhead and the map below move smoothly during playback.
- **Resume bands**: in Chord Dojo, Bass Practice, Voicing Loop and Harmony Lab, a press anywhere on the 続きから band continues, not only on its button.
- **Fixes**: opening Harmony Lab no longer flashes zero clear counts; replaying no longer gives a small click.
- **Data**: v4.4.0 data opens as-is (`harmony-lab-v1.json` stays at `fileVersion` 3, no new storage keys). See [release notes](docs/release/v4.5.0/release-notes.md).

## 4.4.0 - 2026-12-12

- **Harmony Lab**: the menu is three cards (1 sort out the circle of fifths, 2 spread out the ten triads, 3 close the loop of 24 keys), each with the day's clear per key, the 7-days-or-less / 8-days-or-more (time to review) mark and the clear count; the ten-triad warm-up plays ten triads up and back with the octave frame held (arpeggio or block, right, left or both hands, one or two round trips); the 24-key loop goes round major, relative minor and the next key in the order of the circle of fifths ("memorise" repeats a key, "turn" moves on and records); both show the model, the fingering and the guide switches, and name the hand and the note when you miss; a window congratulates you when all 12 keys (24 keys) are done; the Chord Dojo home's circle-of-fifths warm-up entry moved into the menu.
- **Live MIDI**: the small window shows the played chords as the Deck's chord cards above the keys (newest on the right), reads the key and colours degree and function; ▶ lights the sounding card and the row follows it; the save window shows the same key; it holds in a narrow window.
- **BPM**: the progression editor and the MIDI import have one 曲 BPM field (a progression without a BPM plays at the header's BPM, and a hand-made change is saved as the progression's BPM); the header's BPM window offers 40, 80, 100, 120 and 140.
- **Screens**: the Deck's order is the shared select; Custom Drill's small staff goes back to the right-hand, left-hand and single-note colours.
- **Fixes**: a failed restore from a backup goes back to the state before; Live MIDI leaves no sound hanging after a device is unplugged or the sound is changed; the text BPM is clamped to 40–300 and very long input is refused; Enter in a confirm window acts on the focused button; the Chord Dojo judging passes `C(omit3)/E`-style omissions and slash chords.
- **Data**: v4.3.3 data opens as-is. `harmony-lab-v1.json` becomes `fileVersion` 3 (ten-triad and 24-key records; versions 1 and 2 are carried over on opening), and v4.3.3 or earlier does not open a `fileVersion` 3 record (it keeps the file untouched and says so). Three storage keys are new (`loop-vault:harmony-lab-loop24-fingering:v1`, `loop-vault:harmony-lab-loop24-guide:v1`, `loop-vault:harmony-lab-loop24-mode:v1`). See [release notes](docs/release/v4.4.0/release-notes.md).

## 4.3.3 - 2026-12-11

- **Volume**: the volume is two knobs in the header, one for the app's sound and one for the MIDI keyboard's, each with its own mute switch; changing the volume no longer clicks.
- **Deck export**: 書き出す writes what the Deck shows as `harmodeck-progressions.json` (format `harmodeck.progressions` version 1, see [the contract](docs/contracts/harmodeck-progressions-v1.md)) and one MIDI file per progression into a new folder under the chosen one.
- **Saving**: the MIDI screens get 解析して保存 and Ctrl+Enter; the text screen saves many progressions at once (blocks separated by `---`, `.txt` and `.md` can be dropped).
- **Text intake**: rechord spellings are read (φ, -5, +9, omit, Δ, `=` `%` `_` rhythm marks, bars of up to 16 parts); a rechord Markdown export is split into one progression per entry, with the likes filter and the rechord No., poster, date and likes in the memo; an entry that cannot be read can be jumped to with その行へ.
- **Audio**: the Voicing Loop's electric piano plays a card whose chord would pass 0.9 quieter, so the soft clip rounds nothing; the MIDI keyboard's soft clip passes everyday playing untouched and a strike past 0.9 lowers the level instead; the text intake and the progression editor start the playhead with the first chord's sound.
- **Screens**: the header's mode name goes back to that mode's menu; Custom Drill's list card runs its small staff on hover; the model playback shows a playing state; the Harmony Lab examples follow the common BPM and the ear practice plays one chord per bar; the Harmony Lab picker answers the pointer at once; the Deck's ↑↓ stop on folder headers too.
- **Practice**: the Lv6 key recheck result shows its own count, right/wrong and remaining keys; Master 2-5-1 does not record a lap whose BPM changed.
- **Fixes**: live MIDI devices switched quickly no longer leave a connection behind; one Esc closes one window; Ctrl+C / Ctrl+S in the Deck; a 250,000-note MIDI file imports in under a second and a tempo of 0 stops with a reason; the key reader reads `CM` as C major, `ii7` searches as a minor seventh.
- **Data**: v4.3.2 data opens as-is (`fileVersion` 1, `harmony-lab-v1.json`). Three storage keys are new (`loop-vault:midi-monitor-volume:v1`, `loop-vault:app-muted:v1`, `loop-vault:midi-monitor-muted:v2`); the earlier volume and mute keys are read and carried over. See [release notes](docs/release/v4.3.3/release-notes.md).

## 4.3.2 - 2026-12-10

- **Deck**: the screen once called Vault is now Deck in the sidebar, header, search palette (found by deck and vault), buttons, dialogs and toasts; saved progressions stay as they are. ↑↓ walk the rows in screen order with folders open.
- **Screens**: a short line above each screen's name says what it is for; switching from the sidebar slides a marker (off with reduced motion); filled buttons share one hover look; a right-click on a Custom Drill card offers JSON をコピー and 消す.
- **Practice**: the circle of fifths' Step 3 moves on with a common tone held; Voicing Loop's play-along counts a late press at a card's end and an early press of the loop's head correctly; the voicing drill no longer shakes when a section opens; Custom Drill's example holds the lower chords up to the next chord.
- **Live MIDI**: the small window gets a play/stop toggle; closing the save dialog with × or Esc throws the played chords away (続けて弾く keeps them).
- **Audio**: strong electric piano chords clip less; the text intake and the progression editor line up the playhead with the sound from the second chord on.
- **Safety**: closing waits for a save in progress, asks about every screen with unsaved edits, keys no longer reach the screen behind a dialog or an IME composition, a failed Deck load never becomes editable, and a practice file from a newer version opens read-only without a write.
- **Security**: the production CSP no longer lists the dev server; the microphone is allowed only for the app's own pages; publishing checks the three files against SHA256SUMS before the push and the upload.
- **Dependencies**: typescript-eslint 8.74, autoprefixer 10.7.1, ffmpeg-static 5.3.0.
- **Data**: v4.3.1 data opens as-is (`fileVersion` 1, `harmony-lab-v1.json`, all `loop-vault:*` keys unchanged, no new keys). See [release notes](docs/release/v4.3.2/release-notes.md).

## 4.3.1 - 2026-12-09

- **Playback**: playback starts sooner and the playhead and lights follow the sound, including Home's small piano roll; repeated ▶ on the electric piano no longer crackles; the Vault editor and Jazz 「通して聴く」 hold each chord up to the next chord's head; the Vault editor plays from the selected chord and no longer flashes a horizontal scrollbar at the end.
- **MIDI keyboard**: less latency from key to sound, the key velocity reaches the volume, and the level of your own playing matches the progression playback.
- **Voicing Loop / Vault**: pressing a card during playback no longer goes silent and rapid presses no longer make noise; the menu screens' ▶ plays at the shared BPM.
- **Capture / Custom Drill**: dropping a MIDI file while something is loaded asks 追加する / 入れ替える / やめる; the Custom Drill sort uses the app's shared select.
- **Progression bass**: opens on a random progression and key that changes on 次へ (never the same pair twice in a row); 記録して次へ on a preset progression no longer fails to save.
- **Dependencies**: Tauri 2.13, tauri-plugin-dialog 2.9, tauri-plugin-fs 2.8, tauri-plugin-opener 2.7, windows 0.101, Playwright 1.65.2, serde_json 1.0.157 (RUSTSEC-2026-0649/0650/0659); TypeScript 7 waits until the TypeScript API the scripts use reaches 7.
- **Data**: v4.3.0 data opens as-is (`fileVersion` 1, `harmony-lab-v1.json`, all `loop-vault:*` keys unchanged, no new keys). A practice file holding a preset progression-bass record does not open in v4.3.0 or earlier. See [release notes](docs/release/v4.3.1/release-notes.md).

## 4.3.0 - 2026-12-06

- **Audio**: the electric piano and the bass now use samples rendered from the author's physical-modelling engine (four velocity layers on the e-piano; the bass plays in the progression preview and in Bass Practice), and the old FreePats bass set is gone.
- **MIDI keyboard**: with a keyboard connected, every screen sounds the key once — Home, Vault, the Voicing Loop before a progression is loaded, the capture MIDI tab and Settings — following the header's ピアノ｜エレピ choice (also across a switch while a key is held); the header's 「MIDI 鍵盤の同期音」 silences it app-wide, screens that play their own sound never double it, and Bass Practice stays quiet.
- **Capture / Vault editor**: the saved range is dragged on the bar row (band with handles and ×, Shift+→/←, Esc), sections and おすすめの範囲 move there, play from the head and loop; the playhead is a 2px teal line with no position text; code mode keeps its pitches while notes are dragged; notices use the app's bottom-right toast; the follow scroll, the marquee and several labels were reworked.
- **Text import**: `add9`/`add11`/`add13` are read, a bar with three chords splits 2/1/1, and the cards carry beat dots.
- **Custom Drill**: cards page eight at a time (「1–8 / 16 枚」 with arrows), the stage holds still while playing, the lap band lives in the transport with its whole line on hover, a one-bar pattern fills the lane width, the stage row is the app's shared switch, and the timing screen's やり方 card is split into 準備・計測・注意.
- **Bass Practice**: the stop button takes Home's shape, 全部合いました / よく合っています are shown, the root-motion answer says 正解 / ちがいます, and the instrument settings keep the screen still.
- **Switches**: the shared `SegmentedControl` everywhere — Bass Practice's instrument settings (and the practice screens' settings instead of a select), the rating, the ear practice, the Voicing Loop's 判定 (a compact 32px form) and 長調｜短調, and the Harmony Lab/Custom Drill stage rows with their ✓ marks.
- **Ear practice**: the keyboard keeps its height in short windows.
- **Dependencies**: sha2 0.11, windows 0.62.2, jsdom 31; cargo-audit runs in CI; Tauri 2.12 and `@tauri-apps/plugin-opener` 2.7 are held for the next release.
- **Data**: v4.2.0 data opens as-is (`fileVersion` 1, `harmony-lab-v1.json`, all `loop-vault:*` keys unchanged). This version adds `loop-vault:bass-practice-timbre:v1`. See [release notes](docs/release/v4.3.0/release-notes.md).
## 4.2.0 - 2026-12-05

- **Harmony Lab**: rebuilt around voice leading — the pass is decided by the movement of the voices alone, misses are counted (two allowed), and the practice runs four named stages: with the model, without it, in another key, then the next-day test. The same-day block ends in a next-day test and a skill-check pool, finished forms and drills carry a ✓, and one band button moves the practice on.
- **Custom Drill**: a new practice mode where an AI (ChatGPT, Claude or Gemini) writes a drill: comping, a single line, or a chord progression with a voicing for every chord. Paste the reply, listen once, then practise five named stages with lap results, a weak-bar loop and a Vault progression swap.
- **Capture**: parts can be cancelled before analysis; the song BPM is fixed for an import while the shared BPM stays switchable; the save options fold into 詳しい設定; hover chips wait 0.5 s on the first showing and stay quiet while a control is pressed or a MIDI key is played; chords sound to the end of their card; a note held into the next chord is drawn joined in the small roll; and the parts, splits and analysis survive leaving the screen.
- **Key detection**: text imports infer the key from a graded chord fit and tonic evidence over 24 keys, weighted by each chord's length, and leave the key unknown when two keys are too close.
- **Dependencies**: Playwright 1.65.1, zustand 5.1.0, lucide-react 1.84.0, Tauri 2.11.6 and midir 0.11.2. jsdom, sha2, windows-core and `@tauri-apps/plugin-opener` are held until the next Tauri update.
- **Data**: v3.3.0 / v4.0.0 / v4.1.0 data opens as-is (`fileVersion` 1, `harmony-lab-v1.json`, all `loop-vault:*` keys unchanged). Custom Drill adds `custom-drill-v1.json` and `loop-vault:custom-drill-sort:v1`. See [release notes](docs/release/v4.2.0/release-notes.md).

## 4.1.0 - 2026-12-02

- **Branding**: new **1-B fan-deck** icon across the title bar, startup screen, MIDI analysis cover, app icons (PNG/ICO/ICNS) and the Windows installers. NSIS and WiX installers now use the Japanese A-1 dark-navy layout and Japanese UI (`ja-JP` MSI), with sidebar/header/dialog/banner images.
- **Harmony Lab**: expanded to **19 units / 64 drills** (Unit 5-4 canon bass; Unit 18 pedal points and line clichés; Unit 19 passing diminished chords). Added A/B checks, all-key bass envelopes, the circle-of-fifths left-hand fingering for Steps 2–3, and a keyboard fix so keys still held from the previous card are not drawn red while released.
- **Progression editor**: two-row save footer with the session-start chord chip, a note-range baseline taken from every sounding pitch (5 semitones of air, at least 24 rows, edge-aware), a compact two-row 和音/ベース/外した display in 確かめる, a custom teal align-notes check with no toggle jitter, and a stable inspector gutter.
- **MIDI capture**: one-click save from the form name (no second popover), a startup-style loading cover that keeps the current editor and undo history mounted while reading, no more “解析しました” toast, and removal of save-by-section.
- **Live MIDI**: ×/Esc now only closes the import dialog (the small window is not reopened), 「続けて弾く」returns to Live MIDI, and the footer is reordered around the primary save with an outlined destructive action.
- **Everywhere**: native `title=` tooltips replaced by the shared `<HoverTip>` (header, playback, Vault, progression editor, Harmony Lab/Circle of Fifths, title bar), with auto-flip for Vault list rows and folder drawers; Vault chips stay inside the scrolled list.
- **Docs**: refreshed README/README.en with the new hero, 19-unit/64-drill Harmony Lab, a 7-shot gallery and the `HarmoDeck_<version>_x64_ja-JP.msi` download name; added a GitHub Social Preview.
- **Data**: v3.3.0/v4.0.0 data opens as-is (`fileVersion` 1–4, `harmony-lab-v1.json`, all `loop-vault:*` keys unchanged). See [release notes](docs/release/v4.1.0/release-notes.md).

## 4.0.0 - 2026-12-02

- **App rename to HarmoDeck**: Renamed from Loop Vault to **HarmoDeck** across the window title, in-app header, Settings, dialogs, Live MIDI window, MIDI export track names, and documentation. App identifier (`com.takuyakou.loopvault`) and all local storage keys/paths remain unchanged, so v3.3.0 data opens as-is.
- **Voicing Loop**: Added the 6th generated voicing shape **トップライン** (Top-line voicing), automatically applying smooth voice-leading.
- **Chord Dojo — 2-5-1 Master**: Rebuilt around three tabs (**まわす / つかむ / ためす**) with shared transport, a quick-launch card on Dojo Home, a 200 px tall keyboard, and a grand staff fitted cleanly at 720p with aligned right-hand finger labels and matching hand-colour legends.
- **Chord Dojo — Harmony Lab & Warm-up**: Added hit bursts, streak counter, clear bar, 2.6 s auto-advance to the next key, and a unified one-row sliding practice card strip; moved the daily Circle of Fifths warm-up onto the shared practice stage with wrong-note feedback.
- **Chord Dojo — Content curation & expansion**: Curated the Play by Ear active bank (321 active items including 8 new `458`–`465` questions); refreshed Standard Progressions (47 curated + 2 independent Original Practice = 49 cards) with point checks and today-pool additions; expanded Voicing Drill to 23 sets (`VIIø7(♭13)` fix, `minor-251`, `tension-dom-alt`, `micro-marusa`).
- **Header**: new MIDI keyboard monitor switch ("MIDI 鍵盤の同期音"). With it off, notes played on a MIDI keyboard no longer sound on the app's own piano, while 正解音・お手本音・プレビュー音・メトロノーム・ベース音 keep playing — for practising along with an external sound source.
- **Header**: a successful local save no longer flashes "未保存" / "保存中…" in the header; only a real failure ("保存できません") is shown, opening to the left of the action row so the MIDI, sound, BPM, metronome and volume buttons never move.
- **Chord Dojo home**: a long Harmony Lab item no longer squeezes the 「続きから」 band until the label and the tags overlap; the titles and tags shorten with an ellipsis and show their full text on hover.
- **Live MIDI mini window**: three ways to drop chords from the trail — the × on one chip (while the pointer or the keyboard is on it), the trash button for the newest chord one at a time ("直近の1個を消す"), and the ↺ reset button for the whole trail ("弾いた並びをリセット"). Emptying the trail also clears the big chord when no key is held.
- **Vault**: folders open and close smoothly (200ms in, 180ms out) instead of jumping, and a folder's progression can be taken out by dropping it on any 未分類 row, not only on the "未分類" heading. Drop borders keep one width while hovering, and an empty folder reads as a whole drop lane.
- **Vault**: a progression can now be deleted from the Vault itself — "進行を削除" in the row's right-click menu, or the small trash button beside the folder tag in the preview. The same stop-then-undo flow as the progression page follows, and the list no longer shows a sideways scrollbar.
- **Vault**: both delete paths ask first — the same confirmation window a folder delete uses — and then run the stop-and-undo flow ("元に戻す" in the bottom-right notice).
- **Vault**: entering the Vault no longer opens a folder the player closed; the chosen progression still shows in the right pane, and a folder the player opened stays open.
- **Chord Dojo — 2-5-1 Master**: the BPM is now the shared typed/draggable field (40–140) instead of a slider, so the chips beside it no longer shift while changing the tempo. A two-beat window nobody played is no longer reported as a miss (the status line no longer flickers while listening), and a real miss stays readable for about 0.9 s.
- **Data**: v3.3.0 data opens as-is without migration. See [release notes](docs/release/v4.0.0/release-notes.md).

## 3.3.0 - 2026-12-01

- Chord Dojo: new "Harmony Lab" (和声ラボ) — 4 tracks, 17 units and 56 drills from four-part triads and dominant resolution through inversions, borrowed chords, modulation, the seven modes, jazz tensions and the tritone substitution. Listen and compare, then play on a MIDI keyboard; the staff and keyboard spell notes by the chord (Bmaj7's 3rd is D#, not Eb). Drills run in 12 keys (minor drills start in C, A and D minor). All units are open from the start.
- Harmony Lab: a map of all 17 units with per-unit progress, a resume box, and a daily circle-of-fifths warm-up (3–8 minutes, one major key a day). Progress is saved in its own file (`harmony-lab-v1.json`).
- Chord Dojo home: two tiers — the four practices with the right column above, "順番に学ぶ" (Guided practice and Harmony Lab side by side) below; the whole home fits 1440×900 without scrolling. The 2-5-1 Master card shows the count and its three buttons only.
- Chord Dojo: the standard progressions, voicing drill and Harmony Lab map keep their header row (with the back button) on top while scrolling.
- Vault: one-level folders (drag a progression onto a folder; right-click the empty list area for the folder menu), your own order (drag rows or Alt+↑↓), and an "oldest first" sort.
- Vault: new list and preview faces; the row ends with date → edit (pencil) → ♥; the page fits the window and the list and preview scroll inside; long names stay on one line; three chord rows show whole; text progressions get a preview roll; tag windows are no longer clipped.
- Vault: the left nav's Vault reopens the progression page you left and keeps the chosen row. A MIDI dragged to the DAW is named after the progression (`<name>.mid`), and no notice follows the drop.
- Progression page: new face, opens on its first card; "MIDI を DAW へ" matches the Vault button; the quick editor's audition plays the edited chord; "音も合わせる" is renamed "鳴らす音も作り直す" with a one-line explanation.
- Text import: reads m6/9 chords (`Am6/9`), `madd9` and a space before `{ }`; the loop is on from the start; a wider name field; caret and selection show on rows marked for fixing; no notice after saving — a progression written from Voicing Loop's "テキストで入力" goes straight back to Voicing Loop when saved; keyboard-added notes follow the key signature, and the dock's octave marks always read C2–C6.
- MIDI import: opens wide enough for every card name; "詳しい設定" in the save form only when it has content; a recommended range scrolls to its start and selects its first card silently (press again to drop it), and its chip moves into the save form; −/+ change the roll's row height and the keys line up with the roll; the whole-song strip names only segments whose name fits; the "要確認" box's button takes the box's amber.
- Voicing Loop: "運指", "お手本の音" and "弾き合わせ" are named buttons; play-along starts off on every open (the judge is remembered); switching the sound source keeps the chosen chord; the key list moves into a "?" at the end of the sound-source row; the right column gets the Vault's DAW / edit / copy actions and the Vault's play button under the roll.
- Everywhere: notices sit at the bottom right and pause only when the pointer is moved onto them; confirmation windows fade in and out, with four button kinds aligned right ("保存せずに移る" / "保存せずに閉じる" become "保存しない"); screen switches no longer flash black, and switching between the three practice screens keeps the focus on the tab.
- Data: v3.2.0 data opens as it is (`fileVersion` 2 unchanged). A Vault that uses folders or your own order is written as `fileVersion` 4, which v3.2.0 opens read-only as "saved by a newer version" (nothing is lost); without them v3.2.0 opens it as before. See [release notes](docs/release/v3.3.0/release-notes.md).

## 3.2.0 - 2026-11-27

- Voicing shapes rebuilt: "Basic" stays the default and sounds exactly as before; four practice shapes can be chosen instead — shell, rootless A/B (left hand, four notes), shell + upper triad, and quartal — and shell / rootless take two modifiers, "add tension" and "spread" (in Voicing Loop, Basic takes them too, replacing "Colorを加える" / "Open配置"; the added note and the spread follow the shell rules, and Basic's own notes are kept).
- Voicing Loop: Basic now sounds every chord. Chords it could not build (such as 7alt) use the text-import preview voicing and carry the "代わり" (substitute) mark; chords that already sounded are unchanged. Text import and Voicing Loop share the same shapes and names (they had eleven differently named ones). Chords a shape cannot build fall back to a close shape and show the "代わり" (substitute) mark. Low-register spacing follows the textbook low-interval limits (including sixths and sevenths), and the right hand stays within an octave of the left. The rules are pinned by a golden table of 4,320 cases (`docs/contracts/voicing-shapes-p26/golden.json`).
- Voicing Loop: "基本" and "詳しい設定" are merged into one "形" (shape) menu; "最適化" is renamed "なめらかにつなぐ" and moved into the shape menu (same behaviour). Earlier generated-shape choices are mapped to the nearest new shape.
- Text import: selecting a card opens a voicing dock under the panes — a keyboard with the sounding notes and their chord-tone roles, rings for chord tones not yet sounding and marks for the previous card's notes; click keys to add or remove notes; pick a shape from thumbnails, with "add tension" showing the note it adds (e.g. +9 (D)); inversion, octave and "nearer to the previous card"; an edit range (this card / same chord / all cards); "play on a MIDI keyboard" fills the cards in order; undo; keyboard shortcuts (← → ↑ ↓, Shift+↑ ↓, 1–5, S, M, Enter, Esc).
- When edited notes no longer read as the card's chord, the chord is detected again and the name in the input is rewritten (the same detector as keyboard entry). Hand-edited notes are saved as `manual` voicings and shape choices as `text-shape-v1` snapshots; the Vault schema and `fileVersion` 2 are unchanged, and voicings saved by earlier versions keep their notes.
- Cards show small dots for the register of their notes. "音を細かく直す" is removed; open the saved progression from the Vault to edit it in the progression editor.
- Text import: cards lift on hover and keyboard focus like Voicing Loop's cards (shadow, teal edge; no lift with reduced motion).
- Voicing Loop play-along (off by default, next to "お手本の音"): play on a MIDI keyboard with the progression; keys show correct (green ●) and wrong (red ×) notes, the keyboard legend gains both marks while it is on, cards get ✓ / ✖ as they pass, and the status row shows this loop's count. Two judges: chord match (the default; root and 5th optional) or same voicing (±1–2 octaves allowed). Early chords, late releases and pedal-held notes are not counted as mistakes; the cards follow the audible clock.
- Voicing Loop: "この進行を元MIDIに" becomes "この進行を元の音に", a regular button like "運指を編集": MIDI cards go back to 元MIDI and text cards to their saved sound; custom sounds stay.
- Text import: a "next chord" palette opens from the "+" after the last card. It offers five candidates that fit the progression and key (common moves, colour, smooth bass lines, and what your own Vault tends to use) plus the key's seven chords; click to audition, "+" to append (a bar, two beats or one beat), Ctrl+Z to undo. Everything is computed locally.
- Voicing Loop: Space starts and pauses playback wherever the focus is (buttons and cards included), except in text fields.
- The sound band spells note names by their degree in the chord (the 9th of Em7 is F#, not Gb).
- Text import: the "1 / 8 bars" counter next to the transport is gone.
- Text import: after saving, one bottom-right notice with "Voicing Loopで練習" replaces the panel under the preview ("保存した進行を練習できます"); a progression Voicing Loop cannot play says so without internal codes.
- Keyboard entry: PC shortcuts while playing — 1 / 2 / 3 for the length, 0 for a rest, Backspace to undo, Esc to leave.
- Chord sheets with inline chords (`[C]lyrics[G]more`) are read as one chord per bar.
- Chord sheets: `Key:`, `BPM:` / `Tempo:` and `Time Signature:` lines set the key, BPM and meter (tagged 設定), and `--- A Section ---` lines read as headings. An empty BPM field shows the shared BPM as its placeholder (the "試聴 120" note is gone). Line tags no longer sit under the editor's scrollbar.
- Text import also reads comma- and dash-separated chords (`C, G, Am, F`, `C-G-Am-F`) and `.` as a repeat of the previous chord; dashes that mean minor (`C-7`) are read as before.
- "修正作業場" is renamed "進行エディタ" (Progression Editor) in the app and the README.
- The text-import help ("?") moves to the right end of the top band and lists the notation and the shortcuts.
- Layout: the progression editor's tool row stays on one line at 1280 px, and the progression page fills wide windows.
- Removed the unused AI advisor code (front end and Rust commands, and the HTTP client it needed); the settings screen can still check and delete a previously saved API key.
- Repository: `docs/` reorganised into `current/`, `designs/`, `contracts/`, `release/` and `archive/` with an index (`docs/README.md`); old phase documents, reports and evaluation scripts are archived, not deleted. `npm run validate:docs-layout` checks the layout. The README gains a demo and an architecture section.
- v3.1.0 data opens as it is. See [release notes](docs/release/v3.2.0/release-notes.md).
- Voicing Loop: the rule row under the current chord drops internal names (Teacher Style, Literal…) and shows only "ほかの押さえ方" (other voicings) and omitted notes; "MIDI 未接続" moves next to the bar count.
- Panels, menus and the fingering / play-along toggles now fade and slide in and out (instant with reduced motion).
- Slash chords: no note a semitone directly above the slash bass, and a minor ninth against the bass only when two octaves or more apart (e.g. Cmaj7/B, F#m9/G#), in every shape and modifier including Basic and its substitutes; common slash chords sound as before. The golden table is unchanged; a test sweeps every slash chord through Voicing Loop. Text keeps the typed slash-bass letter (F#m9/G# no longer shows as F#m9/Ab).
- Voicing Loop: clicking a card plays the voicing the loop is playing (it could play the source MIDI after switching sources). Switching source, shape, modifiers, rootless order or "なめらかにつなぐ", recall mode and play-along no longer shifts the layout.
- Text import: "最初から" sits next to ↶; "前に近づける" is renamed "前のコードに近づける"; the dock's right side is a labelled grid (形 / 部品 / 位置) and "play on a MIDI keyboard" swaps in place; the help ("?") is a short table.
- Keyboard entry: "もう一度 (R)" repeats the previous chord at the current length (same as `%`); a three-octave keyboard with clearer held keys, the held chord's name and notes, and a close button.
- Resume bands on the home screens are restyled at the same height. Chord Dojo drops in-practice "MIDI not connected" notices except one-line notes where results change, and fixes the ear-practice side column. Button labels no longer wrap.
- Automatic key: a key is taken when 55% of the chords fit it (was 75%); between relative keys the first chord decides. The 覚える / 思い出す swap moves the same way in and out. Text import says "MIDI 未接続" like Voicing Loop.
- Every dropdown opens an in-app list in the app's look (keyboard, type-ahead and Escape included); the closed controls are unchanged.
- The shape menu highlights the hovered item; dropdown lists slide in and fade out; the MIDI capture screen says "ドロップ".
- Text import: `Cmaj7{C3 G3 E4 B4 D5}` sets a card's notes (C4 = middle C, 2–10 notes); the dock still edits them, and the text is not rewritten.
## 3.1.0 - 2026-11-23

- Text import: one input instead of the Standard / Extended switch (both notations still read); paste chord sheets as they are (lyric lines are skipped, full-width symbols are normalised, with a one-line notice and "replace with the tidied text"); `[Section]` headings divide the preview; wavy underlines and a list of fixes, with a one-click fix for German `H` and lower-case roots; cards and input text select each other; right-click or Delete removes a card; new time-signature (1/4–12/4) and key menus.
- Keyboard entry: press "鍵盤で入れる" in text import and add one chord per release from a MIDI keyboard, with the played notes kept as the card's sound, lengths (bar / 2 beats / 1 beat), rests and undo.
- Sample progressions: an empty Vault offers three samples (王道進行, 丸サ進行, 循環進行) tagged `サンプル`.
- Chord Dojo Guided Course: Lv1–Lv2 ear questions accept inversions; Lv4 to the capstone give specific round tips with a compare-with-the-example player; missing keys are green with a clearer dotted ring.
- Voicing Loop: recall mode hides the next shape; octave and detail changes during playback or pause now reach the sound; pause returns to the card's head; stopping fades out without a click.
- Shared Home resume band and button across Bass Practice, Chord Dojo and Voicing Loop (each keeps its own colour); screen text is no longer drag-selectable except inputs, titles, chord lines and notes.
- Keep Vault `fileVersion` 2. v3.0.0 data opens as it is; text progressions saved from now keep repeated chords (`| C | C |`, `%`) as separate attacks. See [release notes](docs/release/v3.1.0/release-notes.md).

## 3.0.0 - 2026-11-22

- Redo the whole interface: new fonts, colours and surfaces, the Home screen (today's loop, practice records, resume), Import (MIDI / text entry and the pre-analysis check), the Vault list and preview, the progression header, the Correction Workspace, Settings, the toast and the sidebar. Search from anywhere with Ctrl+K.
- Show chord names with ♯ / ♭ and Roman-numeral degrees, give an unset key automatically when a progression is imported, and share one BPM across the practice screens.
- Voicing Loop: a new practice screen and progression picker; right-click inside the range clears it, and the range is amber.
- Chord Dojo: a two-column Home; the Guided Course (Lv1–Lv8 and a capstone) with its own stage, restart dialog and course map; 2-5-1 Master top row; Ear Practice (choose, record, judge, result); Voicing Drill.
- Bass Practice: a three-stage practice screen with automatic judging of a played bassline (a guide for single-note playing), and a calmer Home.
- Dependencies: zod 4, vitest 4, vite 7.3.8 and four Rust crates; `npm audit` reports 0 vulnerabilities.
- Keep Vault `fileVersion` 2. v2.1.0 data opens as it is; the new practice records (`guided-course-v1`, `guided-course-advanced-v1`, `voicing-drill-v1`) get their own files on first use. See [release notes](docs/release/v3.0.0/release-notes.md).

## 2.1.0 - 2026-11-08

- Rebuild Chord Dojo: 定番の進行 across 12 keys and random keys, Original Practice, long progressions, 2-5-1 Master, saved progressions, and one visible answer step per judged chord.
- Add Jazz Progressions: 12 keys with random key, octave +1, BPM, listening playback, ① 見て弾く and ② 覚えて弾く, and the shared practice frame with repeats.
- Add Bass Practice (degree / rhythm / bassline / root-motion echo, Record & Compare, MIDI bassline judging) with its own storage namespace.
- Unify MIDI connection across the app, add ear practice, and consolidate the practice screens' layout.
- Capture: delete code cards, cut whole bars and close the gap; smoother preview fades.
- Voicing Loop: MIDI-keyboard sound, smooth navigator fill, audio-clock painting on resume, a sectioned progression picker with two-line rows, and Vault favourites pinned on top.
- Vault: backup rotation counts only real backups, resolves `legacy-import.json` correctly, and still loads when tidying backups fails.
- Text intake: read `minMaj7` and `alt`, keep the classification through save and registered Dojo practice, in a separate storage namespace.
- Test hygiene (R-01) and Rust security advisories (R-02): RUSTSEC fixes via `cargo update`, reviewed audit ignores, and the repaired test gates.
- Keep Vault `fileVersion` 2 and the unchanged Vault schema; new practice records use their own namespaces. See [release notes](docs/release/v2.1.0/release-notes.md).

## 2.0.0 - 2026-10-03

- Unify MIDI / Standard and Extended Text intake through the Correction Workspace; improve timeline/range operations and saving.
- Preserve explicit source/custom pitches across playback and source switching; handle the SMF 120 BPM default without changing Vault v2.
- Integrate the Voicing Loop timeline, keyboard, four explicit sources, generated detail settings and session-only A–B Range Loop.
- Improve restart/first-chord audio, popover dismissal, desktop/narrow layouts and accessibility.
- Use the approved E1-T/inverse/lambda2/gamma1 fingering ranker with fixed Saved anchors and session Developer CURRENT fallback; preserve notes and hand assignment.
- Improve test runner diagnostics/cache boundaries and full release verification.
- Remove the formerly advertised AI Advisor UI from the feature list; its earlier saved API key can still be removed in Settings.

Core v2 NO-GO / diagnostic-only proposals remain unpromoted. Vault fileVersion remains 2; no release-specific data migration is introduced. See [release notes](docs/release/v2.0.0/release-notes.md).

## 1.1.0 - 2026-08-12

Historical notes: [v1.1.0](docs/release/v1.1.0/release-notes.md).

## 1.0.0 - 2026-08-04

Initial published Windows release.
