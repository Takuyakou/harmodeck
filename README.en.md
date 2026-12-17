<div align="center">

<img src="public/loop-vault-icon.svg" width="88" height="88" alt="HarmoDeck">

<h1>HarmoDeck</h1>

[日本語](README.md) | English

[![Security and test gates](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml/badge.svg)](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml)
[![Latest release](https://img.shields.io/github/v/release/Takuyakou/harmodeck)](https://github.com/Takuyakou/harmodeck/releases/latest)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)
![Privacy: 100% Local](https://img.shields.io/badge/privacy-100%25%20local-42d8c6)

**A Windows app that turns chord progressions you love into your own vocabulary.**

HarmoDeck is a Windows desktop songwriting and practice companion built around three pillars: **Store (Deck)**, **Loop (Voicing Loop)**, and **Train (Chord Dojo, Harmony Lab, Ear & Bass)**. All data stays on your PC and is never sent outside.
**Song Practice** lets you load a MIDI file and practise a passage on your keyboard. Follow the score and piano roll, or open the sheet music on its own. Suggested finger numbers are optional.


*Formerly Loop Vault (existing data through v3.3.0 opens as-is).*

[![Download for Windows](https://img.shields.io/badge/Download%20for%20Windows-42d8c6?style=for-the-badge&logo=windows&logoColor=0b1220)](https://github.com/Takuyakou/harmodeck/releases/latest)

</div>

---

![Voicing Loop: current and next chord, hand fingerings, progression timeline, 88-key keyboard](docs/images/v3-voicing-loop.png)

*Screenshots were captured with synthetic data created for this README. No personal Deck contents, MIDI or recordings are included.*

![Demo: text to chord cards and a shape change → looping in Voicing Loop → one Chord Dojo question](docs/images/v3-demo.gif)

*A 25-second demo without sound: text import → looping in Voicing Loop (playhead, fingerings, 88-key keyboard) → Chord Dojo. Everything shown uses synthetic data.*

---

## Three pillars of HarmoDeck

<table>
<tr>
<th width="33%">1. Store<br><small>Capture &amp; Deck</small></th>
<th width="33%">2. Loop<br><small>Voicing Loop</small></th>
<th width="33%">3. Train<br><small>Chord Dojo &amp; Custom Drill</small></th>
</tr>
<tr>
<td valign="top">

Import MIDI files or chord-chart text, refine notes, chord names and bar boundaries while listening, and keep the result in the Deck. Folders, custom ordering, key/degree/tag search and drag-and-drop MIDI export into a DAW are built in.

</td>
<td valign="top">

Practise a saved progression with the current and next chord, left/right fingerings, the chord timeline and an 88-key keyboard. Six generated voicing shapes (Basic, Shell, Rootless A/B, Shell + Upper Triad, Quartal, Top-line) and real-time MIDI play-along judging are included. Choose the piano or the electric piano for the preview and the MIDI keyboard; the electric piano and the bass use the author's physical-modelling engine sounds.

</td>
<td valign="top">

Build chord and harmony vocabulary with the Guided Course, Standard Progressions, 2-5-1 Master, Play by Ear, Voicing Drill and Harmony Lab, and train your bass ear and playing in Bass Practice. For anything the app does not cover, Custom Drill lets an AI write the drill and brings it in.

</td>
</tr>
</table>

> [!TIP]
> A MIDI keyboard is optional: capture, editing and every practice screen work with on-screen controls. Even with an empty Deck you can start right away from Chord Dojo, Harmony Lab or the three built-in sample progressions.

## Screens

<table>
<tr>
<td width="50%" valign="top">

### Home

Today's Loop, Continue, recent progressions and your personal drawer in one place. Audition chords, then move straight into Voicing Loop, Chord Dojo or the progression editor.

<img src="docs/images/v3-home.png" width="100%" alt="Home">

</td>
<td width="50%" valign="top">

### Capture & Progression Editor

Supports MIDI files and chord-chart text. Check part roles before analysis, then edit notes, chord names, splits, joins, and bar deletions while listening. The original MIDI file is never rewritten.

<img src="docs/images/v3-correction-workspace.png" width="100%" alt="Progression Editor">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Deck

Filter by key, chord/degree search, favourites, source, length and tags. Preview the voicing on the right, then send the progression to your DAW, Voicing Loop, Chord Dojo or Bass Practice.

<img src="docs/images/v3-vault.png" width="100%" alt="Deck">

</td>
<td width="50%" valign="top">

### Chord Dojo

Guided Course (Lv1–Lv8 plus a final review), Standard Progressions, 2-5-1 Master, Play by Ear, Voicing Drill and Harmony Lab. Without a MIDI keyboard, self-marking with "played / not yet" keeps practice moving.

<img src="docs/images/v3-chord-dojo.png" width="100%" alt="Chord Dojo">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Bass Practice

Four listen-and-copy exercises (degrees, rhythm, root motion, chord-progression bass) plus practice against a MIDI bassline. Record and check timing and pitch, with 4/5-string, right/left-handed and fret-range settings.

<img src="docs/images/v3-bass-practice.png" width="100%" alt="Bass Practice">

</td>
<td width="50%" valign="top">

### Custom Drill

Have an AI (ChatGPT, Claude or Gemini) write a drill the app does not have, and paste it in: comping rhythms, single lines or chord progressions, in five stages — listen, pattern only, slow, target tempo, no click.

<img src="docs/images/v4-custom-drill.png" width="100%" alt="Custom Drill">

</td>
</tr>
</table>

---

## Download & getting started

Choose a file from **Assets** on the [latest release page](https://github.com/Takuyakou/harmodeck/releases/latest). The setup executable is the usual choice.

| File | Use |
| --- | --- |
| `HarmoDeck_<version>_x64-setup.exe` | **Install and use.** Run it and follow the installer (Japanese installer supported) |
| `HarmoDeck_<version>_x64_ja-JP.msi` | If you prefer the Windows Installer format |
| `HarmoDeck.exe` | Run without installing |
| `SHA256SUMS` | SHA-256 checksums for verifying downloads |

1. Download and install the setup executable above
2. On first launch, start from whichever fits you best:
   - **Start with your own MIDI or chords**: Open **取り込む** (Capture), drop a MIDI file or type chord names, review the notes, save to the **Deck**, and practise in **Voicing Loop**
   - **Start playing right away without MIDI**: Even with an empty Deck, open **Chord Dojo** and jump straight into the Guided Course, Harmony Lab, Standard Progressions or 2-5-1 Master. The empty Deck also offers three sample progressions
3. Connect a MIDI keyboard from the **MIDI** button in the header (it reconnects automatically next time)

> [!NOTE]
> The Deck, settings, practice history and recordings stay entirely on your PC. HarmoDeck does not send MIDI files or recordings to external servers or external AI services. Under **設定** (Settings) → **データ** (Data), you can inspect the storage folder, export/import the Deck and restore from automatic backups. All screenshots in this README were captured with synthetic data; no personal Deck contents, MIDI or recordings are used.

---

## Requirements & notes

- **Platform**: Windows (x64). Requires [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) (included in Windows 11)
- **Unsigned binaries**: Release executables are currently unsigned. If Windows shows a warning, confirm the download came from this repository's Releases page and verify against `SHA256SUMS`
- **MIDI analysis**: Analysis is not a perfect automatic transcription; melodies, ornaments and dense harmonies may need review and adjustment in the Progression Editor
- **Fingering & meter limits**: Finger numbers are practice guidance and can be customised per progression. Voicing Loop supports constant meters from 1/4 to 12/4

<details>
<summary>Open architecture & tech stack</summary>

| Layer | Stack |
| --- | --- |
| Desktop | Tauri 2 / Rust (file persistence, MIDI drag-and-drop into a DAW, MIDI keyboard input via midir) |
| Front end | React 18 / TypeScript / Vite 7 / Tailwind CSS |
| State & data contracts | Zustand / Zod (validation at the storage boundary and tests that load data from earlier versions) |
| Audio | Tone.js (piano: Salamander Grand Piano samples; electric piano and bass: samples rendered from the author's physical-modelling engine) |
| Testing & CI | Vitest / Playwright / cargo test / GitHub Actions (Windows & Ubuntu) |

- **A music core kept apart from the UI**: MIDI analysis, chord theory and transposition, text progression parsing, voicing shapes and progression-aware voicing choice, and practice judging live in plain TypeScript under `src/domain/`, with no React, DOM or audio runtime. Every change runs through 7,500+ Vitest tests, 1,500+ Playwright checks (screens, visuals, accessibility) and 54 Rust tests. Voicing shapes are pinned by a golden table of 4,320 cases.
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

Use `npm run test:fast` during development, `npm run test:feature` for targeted areas, and `npm run test:full -- --fresh` for an uncached full run.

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
