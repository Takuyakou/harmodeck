# HarmoDeck

[日本語](README.md) | English

[![Security and test gates](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml/badge.svg)](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml) [![Latest release](https://img.shields.io/github/v/release/Takuyakou/harmodeck)](https://github.com/Takuyakou/harmodeck/releases/latest) ![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)

**A Windows app that turns chord progressions you love into your own vocabulary.**

HarmoDeck is a Windows desktop songwriting and practice companion built around three pillars: **Store (Vault)**, **Loop (Voicing Loop)**, and **Train (Chord Dojo, Harmony Lab, Ear & Bass)**. All data stays on your PC.

*Formerly Loop Vault (existing data through v3.3.0 opens as-is).*

[Download for Windows](https://github.com/Takuyakou/harmodeck/releases/latest)

![Voicing Loop: current and next chord, hand fingerings, progression timeline, 88-key keyboard](docs/images/v3-voicing-loop.png)

*Screenshots were captured with synthetic data created for this README. No personal Vault, MIDI or recordings are included.*

![Demo: text to chord cards and a shape change → looping in Voicing Loop → one Chord Dojo question](docs/images/v3-demo.gif)

*A 25-second demo without sound: text import → looping in Voicing Loop (playhead, fingerings, 88-key keyboard) → Chord Dojo. Everything shown uses synthetic data, so the workflow can be seen without running the `.exe`.*

---

## Three pillars of HarmoDeck

- **1. Store (Capture & Vault)**: Import MIDI files or chord progression text, refine notes, chord names and bar boundaries while listening, and organise your library with folders, custom ordering, key/degree/tag search, and drag-and-drop MIDI export into your DAW
- **2. Loop (Voicing Loop)**: Practise saved progressions along an 88-key keyboard, live fingerings and chord timeline. Pick from six generated voicing shapes (Basic, Shell, Rootless A/B, Shell + Upper Triad, Quartal, and Top-line) and test yourself with real-time MIDI play-along judging
- **3. Train (Chord Dojo, Harmony Lab, Ear & Bass)**: Internalise progressions and harmony through the Guided Course, Harmony Lab (with daily circle-of-fifths warm-ups), Standard Progressions, 2-5-1 Master, Play by Ear, Voicing Drill and recorded Bass Practice

## Getting started

1. Open the [latest release](https://github.com/Takuyakou/harmodeck/releases/latest), download `HarmoDeck_<version>_x64-setup.exe` from **Assets**, and run the installer
2. Once launched, start from whichever fits you best:
   - **Start with your own MIDI or chords**: Open **取り込む** (Capture), drop a MIDI file or type chord names, review the notes, save to **Vault**, and practise in **Voicing Loop**
   - **Start playing right away without MIDI**: Even with an empty Vault, open **Chord Dojo** and jump straight into **ガイド練習** (Guided Course), **和声ラボ** (Harmony Lab), **定番の進行** (Standard Progressions) or **2-5-1 Master**. You can also add three sample progressions from the empty Vault and play them in **Voicing Loop**
3. Connect a MIDI keyboard from the **MIDI** button in the header (it reconnects automatically next time). Every practice screen also works without a MIDI keyboard

---

## Screens & features

### Home

Your daily hub for HarmoDeck.

- **Today's Loop (今日のループ)**: Highlights a progression from your Vault with a mini piano roll and playable chord cards, with direct links to practise, edit or drag MIDI to a DAW
- **Continue (続きから)**: Jump back into your most recent practice session or edited progression in one click
- **Recent progressions, practice activity & drawer**: Audition chords directly or browse your collection by key

![Home: Today's Loop, Continue, recent progressions, capture and practice shortcuts](docs/images/v3-home.png)

### Capture & Progression Editor (Store)

Supports Standard MIDI Files (`.mid` / `.midi`) and text chord progressions.

- **MIDI import**: Drag and drop one or multiple files, choose part roles (bass, harmony, melody) before analysis, and detect keys automatically
- **Progression Editor**: Exclude/restore notes, add or adjust pitches, rename chords, split/merge boundaries, and cut whole bars while listening. Original MIDI files are never modified
- **Text import**: Type progressions such as `| Dm7 G7 | Cmaj7 | Am7 | F G |` or paste a chord sheet as it is, and audition them before saving. Lyric lines are skipped; meters, `%` re-attack, `_` rest, `=` hold, jazz notation such as `Cm(maj7)` and `G7alt`, and inline chords (`[C]lyrics`) are supported. Select a card to adjust its voicing (shape, inversion, octave) on the spot. You can also add chords one at a time by playing them on a MIDI keyboard

![Progression Editor: chord cards, piano roll, recommended ranges and saving to the Vault](docs/images/v3-correction-workspace.png)

### Vault (Store)

Your local library of saved progressions.

- **Search & filter**: Filter by key band (major / minor), chord name or degree (e.g. `2-5-1`), favourites, source type, length and tags
- **Organise**: Gather progressions into one-level folders (drag a row onto a folder) and keep them in your own order
- **Audition & edit**: Preview individual chords in the side panel, or open the detail page to adjust chords and voicings and overwrite or save as a new copy
- **Use in production**: Drag and drop MIDI straight into your DAW, or send any progression directly to Voicing Loop or Chord Dojo

![Vault: key band, search and filters, saved progression list, preview panel and DAW drag](docs/images/v3-vault.png)

### Voicing Loop (Loop)

Loop a saved progression while watching the voicings and hand movement (shown in the top screenshot).

- **Everything in one view**: Large current chord, upcoming chords, left/right finger numbers, movement to the next chord, progression timeline and an 88-key keyboard
- **Four voicing sources**: Switch between Saved, Source MIDI, Custom (your own registered notes) and Generated. Generated voicings offer Basic plus five practice shapes — shell, rootless A/B, shell with an upper triad, quartal, and **Top-line** (melody-first top voice with smooth voice-leading applied automatically) — with optional added tension and a two-hand spread
- **Play-along**: Play with the loop on a MIDI keyboard and see right and wrong notes, and which chords you got, as you go
- **Flexible looping**: Adjust BPM, key, octave and count-in, and set chord-level A–B section loops on the timeline. Pick progressions sorted by favourites and recent use

### Chord Dojo (Train)

Structured keyboard and ear training so progressions become second nature—works even with an empty Vault.

- **Guided Course (ガイド練習)**: 9 progressive stages from Lv1 (major & minor) to Lv8 (expanding harmonic vocabulary) plus a capstone check, connecting chord names, ear and progressions
- **Harmony Lab (和声ラボ)**: 4 tracks, 17 units and 56 drills — from four-part triads and dominant resolution through inversions, borrowed chords, modulation, modes and jazz tensions — heard side by side, then played in 12 keys with hit bursts, streak tracking, a clear bar and automatic key progression, plus a 3–8 minute daily circle-of-fifths warm-up on the shared stage
- **2-5-1 Master**: Drill Forms A–D across all 12 keys across three tabs (**まわす / つかむ / ためす**) with shared transport, grand staff and large keyboard
- **Standard Progressions (定番の進行)**: 47 curated progressions plus 2 independent Original Practice progressions (49 cards total) across 12 keys or random keys
- **Play by Ear (耳で弾く)**: Curated active bank of 321 questions including new intermediate/upper-extension drills played back by ear with score history
- **Voicing Drill (ボイシングドリル)**: 23 sets of timed drills across turnarounds, diatonic chains, tension shapes and short modulations
- **Today's mix, Chord Shapes, Saved Progressions & Registered Voicings**: Practise your own Vault progressions and saved voicings alongside built-in drills
- Judges your playing automatically with a MIDI keyboard, or lets you self-mark when practising without one

![Chord Dojo: Standard Progressions, 2-5-1 Master, Play by Ear, Voicing Drill, Guided Course and Harmony Lab](docs/images/v3-chord-dojo.png)

### Bass Practice (Train)

Dedicated ear and playing practice for bass.

- **Listen & echo (4 modes)**: Degrees, Rhythm, Root Motion and Basslines over Chord Progressions (supports your Vault progressions)
- **Play & check**: Import **MIDI basslines** and practise along with the reference
- Record your take and review pitch and timing note by note. Supports 4-string / 5-string, right / left handedness and fret-range settings

![Bass Practice: four echo modes, MIDI bassline practice and instrument fretboard settings](docs/images/v3-bass-practice.png)

### Live MIDI & global controls

- **Live MIDI**: Displays pressed notes and chord candidates in real time, lets you select a range from your played history to save into the Vault, and offers a compact mini window
- **Header controls**: Switch preview sound (piano / electric piano), global BPM, metronome and master volume from any screen
- **Command palette**: Press `Ctrl+K` to jump quickly to any screen or saved progression

---

## Download files

Available under **Assets** on the [latest release](https://github.com/Takuyakou/harmodeck/releases/latest). Most users should choose the setup installer.

| File | Use |
| --- | --- |
| `HarmoDeck_<version>_x64-setup.exe` | **Recommended.** Standard Windows installer |
| `HarmoDeck_<version>_x64_en-US.msi` | Windows Installer package |
| `HarmoDeck.exe` | Portable executable (run without installing) |
| `SHA256SUMS` | SHA-256 checksums for verifying downloads |

## Data & privacy

- Your Vault, settings, practice history and recordings stay entirely on your PC
- HarmoDeck does not send MIDI files or recordings to external servers or external AI services
- Under **設定** (Settings) → **データ** (Data), you can inspect the storage folder, export/import your Vault and restore from automatic backups
- All screenshots in this README were captured with synthetic data; no personal Vault, MIDI or recordings are used

## Requirements & notes

- **Platform**: Windows (x64). Requires [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (included in Windows 11)
- **Unsigned binaries**: Release executables are currently unsigned. If Windows shows a warning, confirm the download came from this repository's Releases page and verify against `SHA256SUMS`
- **MIDI analysis**: Analysis is not a perfect automatic transcription; melodies, ornaments and dense harmonies may need review and adjustment in the Progression Editor
- **Fingering & meter limits**: Finger numbers are practice guidance and can be customised per progression. Voicing Loop supports constant meters from 1/4 to 12/4

---

## Architecture

<details>
<summary>Open architecture & tech stack</summary>

| Layer | Stack |
| --- | --- |
| Desktop | Tauri 2 / Rust (file persistence, MIDI drag-and-drop into a DAW, MIDI keyboard input via midir) |
| Front end | React 18 / TypeScript / Vite 7 / Tailwind CSS |
| State & data contracts | Zustand / Zod (validation at the storage boundary and tests that load data from earlier versions) |
| Audio | Tone.js (sampled piano and bass) |
| Testing & CI | Vitest / Playwright / cargo test / GitHub Actions (Windows & Ubuntu) |

- **A music core kept apart from the UI**: MIDI analysis, chord theory and transposition, text progression parsing, voicing shapes and progression-aware voicing choice, and practice judging live in plain TypeScript under `src/domain/`, with no React, DOM or audio runtime. Every change runs through 7,300+ Vitest tests, 1,400+ Playwright checks (screens, visuals, accessibility) and 52 Rust tests. Voicing shapes are pinned by a golden table of 4,320 cases.
- **Smooth playback**: Voicing Loop uses `Tone.Transport` as its single clock and draws the playhead with `requestAnimationFrame`, outside React re-renders. Pause and stop fade the output briefly before releasing voices, so there are no clicks.
- **Local-only data and verifiable releases**: No data leaves your PC. The repository runs automated privacy checks and npm / RustSec audits, and each release confirms that the published tree is the tree that passed the tests, with `SHA256SUMS` for the packaged files.
- **Work shared with AI**: The author owns the requirements, the final calls and the acceptance criteria; design drafts, task instructions, implementation and verification are shared with AI. Test and check gates are set first, and only work that passes them goes in.

See [docs/README.md](docs/README.md) for the design documents and records.

</details>

## Development & build

<details>
<summary>Local setup / build / test commands</summary>

### Prerequisites

- [Node.js](https://nodejs.org/en/download) 22.x and npm
- [Rust / Cargo](https://rustup.rs/) (MSVC toolchain on Windows)
- [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) (C++ Build Tools, WebView2, etc.)

### Development

```bash
npm ci
npm run dev          # Browser dev view (http://localhost:1420, in-memory Vault)
npm run tauri -- dev # Run as Windows desktop app
```

### Build

```bash
npm run build                        # Build web frontend
npm run tauri -- build               # Build Windows executable and installers
npm run tauri -- build --no-bundle   # Build executable only without installers
```

### Tests & checks

```bash
npm run lint
npm test
npm run test:e2e
npm run security:scan
npm run validate:docs-layout
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

Use `npm run test:fast` during development, `npm run test:feature` for targeted areas, and `npm run test:full -- --fresh` for an uncached full run.

</details>

- [Documentation index (docs)](docs/README.md)
- [CHANGELOG](CHANGELOG.md)

## License

**This repository is not open source.** Source code is published for review and evaluation only.
See [LICENSE](LICENSE) for terms covering use, execution, modification and redistribution. Commercial use, modification and redistribution require the copyright holder's written permission.

Bundled third-party audio and fonts keep their respective licences:

- **FreePats Bass Guitar YR** (bass samples): CC0-1.0 (`src/features/bass-practice/assets/freepats-bass-yr/`)
- **Salamander Grand Piano V3** (piano samples, Alexander Holm): CC BY 3.0 (`src/audio/assets/salamander-piano/`)
- **Bundled fonts** (Inter, Noto Sans JP, Noto Sans Symbols subset, IBM Plex Mono): SIL Open Font License 1.1 (`src/assets/fonts/`)
