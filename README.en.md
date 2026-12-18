<div align="center">

<img src="public/loop-vault-icon.svg" width="88" height="88" alt="HarmoDeck">

<h1>HarmoDeck</h1>

[日本語](README.md) | English

[![Latest release](https://img.shields.io/github/v/release/Takuyakou/harmodeck)](https://github.com/Takuyakou/harmodeck/releases/latest)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)

**A Windows app that turns chord progressions you love into your own vocabulary.**

HarmoDeck is a songwriting and practice tool. Pick out a progression from a song, listen for what gives it its character, and try a variation in your own music.

[Download for Windows](https://github.com/Takuyakou/harmodeck/releases/latest) · [What’s new in v5.1.0 (Japanese)](docs/release/v5.1.0/release-notes.md) · [Getting started](#start)

</div>

[![Hear a four-bar loop, follow both hands in Voicing Loop, then see the same chords with a melody in the piano roll and score in Song Practice.](docs/images/v5-demo.gif)](docs/images/v5-demo.mp4)

[**Watch with sound (30 sec, MP4)**](docs/images/v5-demo.mp4) · Recorded in v5.0.0

<details>
<summary>View a still of the home screen</summary>

![The home screen playing today’s loop with a shelf of recent progressions](docs/images/v51-home.png)

</details>
<a id="loop"></a>

## From a chord change you love to a song of your own

Try this four-bar loop. Open **取り込む (Import)**, select **テキスト (Text)** and paste the chart.

```text
Key: C major
BPM: 92
| Dm7 | G7 | Cmaj7 | A7 |
```

**Listen to the turn back to Dm7.** Loop the four bars, then change the last chord from A7 to Am7. Just one note changes, C♯ to C. Listen for the difference as the loop returns to Dm7.

![Four chord cards made from the example chart](docs/images/v51-capture.png)

**Keep both versions in Deck.** Give them names that will help you remember the difference. When you need a way back into a verse, search by chord name or scale degree and listen again. You can also bring in a MIDI file and adjust the chord boundaries by ear.

![Deck with five saved progressions and a preview of the four-bar example](docs/images/v51-deck.png)

**Try a different voicing.** Open the progression in **Voicing Loop**. Keep the chords and change the top note or the spacing between the hands. Listen to the melody that emerges from the top notes.

![Voicing Loop showing the move from Dm7 to G7 for each hand](docs/images/v51-loop.png)

**Use it in your song.** Drag the progression from Deck into your DAW as MIDI. Try it under a melody you’ve written, then change the rhythm or bass line to fit.

<a id="dojo"></a>

## Train your ear and hands in Chord Dojo

Choose **自分の進行 (My progressions)** to practice a passage you saved in Deck. Start with triads in **ガイド練習 (Guided practice)** or pick a song pattern in **定番の進行 (Common progressions)**. Take a ii–V–I through twelve keys in **2-5-1 Master**, compare chord sounds in **和声ラボ (Harmony Lab)**, or try the ear training and voicing drills.

For a short session, try the circle of fifths, ten triads or the 24-key loop. A record stamp marks each warmup you finish today. Quick practice covers chord recognition and sight-reading.

![Chord Dojo’s lesson covers and daily practice plan](docs/images/v51-chord-dojo.png)

<details>
<summary>Explore Bass Practice and Custom Drill</summary>

**Bass Practice** lets you play back a bass part by ear or follow a MIDI bass line. Record a take to review pitch and timing.

![Bass exercises and fretboard settings](docs/images/v51-bass-practice.png)

**Custom Drill** accepts your own rhythm, single-note and chord exercises. Try the built-in example that anticipates the next bar on the offbeat of beat four.

![Three example exercises in Custom Drill](docs/images/v51-custom-drill.png)

</details>

<a id="song"></a>

## Learn two bars in Song Practice

If the first few notes of a chorus keep tripping you up, drop your MIDI file into **Song Practice**. Check the part assigned to each hand, open the song from your library and select those two bars.

![Bars 9 and 10 and the start of the next bar, with notation, a piano roll and fingering suggestions](docs/images/v51-song.png)

Use **おまかせ (Guided)** to hear the passage, play the right and left hands separately, then put them together. To repeat just the left hand at a slower speed, choose **手動 (Manual)**. Finger numbers are suggestions. You can hide them in the practice settings, and they never affect scoring.

When you’re ready to read ahead, choose **楽譜を開く (Open score)**. The score advances as you play. Pause to look back or check the next system.

![Score view in the Paper theme](docs/images/v51-score.png)

<a id="start"></a>

## Download & getting started

Choose a file from **Assets** on the [latest release page](https://github.com/Takuyakou/harmodeck/releases/latest).

| File | Use |
| --- | --- |
| `HarmoDeck_<version>_x64-setup.exe` | **Install and use.** Run it and follow the installer (Japanese installer supported) |
| `HarmoDeck_<version>_x64_ja-JP.msi` | If you prefer the Windows Installer format |
| `HarmoDeck.exe` | Run without installing |
| `SHA256SUMS` | SHA-256 checksums for verifying downloads |

Select your MIDI input using the keyboard icon at the top. Without a keyboard you can still practise with self-assessment in Chord Dojo. Data from Loop Vault, the former name of HarmoDeck, carries over.

> [!NOTE]
> The Deck, settings, practice history and recordings stay entirely on your PC. HarmoDeck does not send MIDI files or recordings to external servers or external AI services. Under **設定** (Settings) → **データ** (Data), you can inspect the storage folder, export/import the Deck and restore from automatic backups. All screenshots in this README were captured with synthetic data; no personal Deck contents, MIDI or recordings are used.

---

## Requirements & notes

- **Platform**: Windows (x64). Requires [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (included in Windows 11)
- **Unsigned binaries**: Release executables are currently unsigned. If Windows shows a warning, confirm the download came from this repository's Releases page and verify against `SHA256SUMS`
- **MIDI analysis**: Analysis is not a perfect automatic transcription; melodies, ornaments and dense harmonies may need review and adjustment in the Progression Editor
- **Fingering and meter**: Song Practice suggests finger numbers automatically. In Voicing Loop, you can edit and pin fingerings per progression and use a constant meter from 1/4 to 12/4.

<details>
<summary>Open architecture & tech stack</summary>

| Layer | Stack |
| --- | --- |
| Desktop | Tauri 2 / Rust (file persistence, MIDI drag-and-drop into a DAW, MIDI keyboard input via midir) |
| Front end | React 18 / TypeScript / Vite 7 / Tailwind CSS |
| State & data contracts | Zustand / Zod (validation at the storage boundary and tests that load data from earlier versions) |
| Audio | Tone.js (piano: Salamander Grand Piano samples; electric piano and bass: samples rendered from the author's physical-modelling engine) |
| Testing & CI | Vitest / Playwright / cargo test / GitHub Actions (Windows & Ubuntu) |

- **A music core kept apart from the UI**: MIDI analysis, chord theory and transposition, text progression parsing, voicing shapes and progression-aware voicing choice, and practice judging live in plain TypeScript under `src/domain/`, with no React, DOM or audio runtime. Voicing shapes are pinned by a golden table of 4,320 cases.
- **Smooth playback**: Voicing Loop uses `Tone.Transport` as its single clock and draws the playhead with `requestAnimationFrame`, outside React re-renders. Pause and stop fade the output briefly before releasing voices, so there are no clicks.
- **Local-only data and verifiable releases**: No data leaves your PC. The repository runs automated privacy checks and npm / RustSec audits, and each release confirms that the published tree is the tree that passed the tests, with `SHA256SUMS` for the packaged files.
- **Work shared with AI**: The author owns the requirements, the final calls and the acceptance criteria; design drafts, task instructions, implementation and verification are shared with AI. Test and check gates are set first, and only work that passes them goes in.

See [docs/README.md](docs/README.md) for the design documents and records.

</details>

<details>
<summary>Local setup / build / test commands</summary>

### Prerequisites

- [Node.js](https://nodejs.org/en/download) 22.x and npm
- [Rust / Cargo](https://rustup.rs/) (MSVC toolchain on Windows)
- [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/) (C++ Build Tools, WebView2, etc.)

### Development

```bash
npm ci
npm run dev          # browser development (http://localhost:1420 / in-memory Deck)
npm run tauri -- dev # run as the Windows desktop app
```

### Build

```bash
npm run build                        # web frontend
npm run tauri -- build               # Windows executable and installers
npm run tauri -- build --no-bundle   # executable only, no installer
```

### Tests and checks

```bash
npm run lint
npm test
npm run test:e2e
npm run security:scan
npm run validate:docs-layout
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

Use `npm run test:fast` during development, `npm run test:feature` for targeted areas and `npm run test:full:all` for the full suite including heavy and real-time audio checks.

</details>

- [Documentation index (docs)](docs/README.md)
- [CHANGELOG](CHANGELOG.md)

## License

**This repository is not open source.** Source code is published for review and evaluation only.
See [LICENSE](LICENSE) for terms covering use, execution, modification and redistribution. Commercial use, modification and redistribution require the copyright holder's written permission.

Bundled third-party audio and fonts keep their respective licences:

- **Salamander Grand Piano V3** (piano samples, Alexander Holm): CC BY 3.0 (`src/audio/assets/salamander-piano/`)
- **Electric piano and bass sounds**: rendered from the author's own physical-modeling instruments
- **Bundled fonts** (Inter, Noto Sans JP, Noto Sans Symbols subset, IBM Plex Mono): SIL Open Font License 1.1 (`src/assets/fonts/`)
