# harmodeck.progressions (version 1)

V433 U18. The Deck's 「書き出す」 writes a folder a person can carry to another app: one JSON file that
describes the chosen progressions, and one Standard MIDI File per progression. This contract fixes the JSON
shape and the bundle's file layout. It is written for a reader who builds on the exported files, not for the
Deck's own storage; the Deck's vault file is a different format and does not change.

## 1. Bundle layout

The person chooses a parent folder. The app makes one new folder under it and writes only inside that folder:

```
<parent>/HarmoDeck 書き出し YYYY-MM-DD HHmm/
  harmodeck-progressions.json
  midi/<folder name>/<progression name>.mid
  midi/未分類/<progression name>.mid
```

- The folder's name uses the local clock. If the name is taken, ` (2)`, ` (3)` … is appended until
  `create_dir` succeeds; the folder is made and named by the Rust command, never overwritten.
- `<folder name>` is the Deck folder's name; progressions outside every folder go under `midi/未分類/`.
- `<progression name>` is the name the Deck's list and editor show (`shownName`). `.mid` is appended unless
  the name already ends with `.mid` or `.midi`.
- Folder and file names are made safe for Windows: `< > : " / \ | ? *` and control characters become `_`,
  trailing spaces and dots are removed, the name stops at 80 characters, and `CON`, `PRN`, `AUX`, `NUL`,
  `COM1`–`COM9`, `LPT1`–`LPT9` gain a trailing `_`. Two names that collide (including after the replacement,
  and regardless of letter case) are numbered in the Deck's own order: the earlier one keeps the name, the
  later one gets ` (2)`, ` (3)` ….
- The bundle is at most 2000 files and 64 MiB of decoded contents. A bundle over either limit is refused
  before anything is written. An existing file is never overwritten: a bundle that would do so is refused.

## 2. Document

```json
{
  "format": "harmodeck.progressions",
  "version": 1,
  "exportedAt": "2026-12-10T12:00:00+09:00",
  "app": { "name": "HarmoDeck", "version": "4.3.3" },
  "progressions": []
}
```

| Field | Type | Notes |
|---|---|---|
| `format` | string | Always `"harmodeck.progressions"`. |
| `version` | number | Always `1`. |
| `exportedAt` | string | Local time with the offset, second precision (`2026-12-10T12:00:00+09:00`). |
| `app.name` | string | Always `"HarmoDeck"`. |
| `app.version` | string | The app version that wrote the file. |
| `progressions` | array | The chosen progressions, in the order described in §5. Empty only when the Deck shows no progression (the app then writes nothing instead). |

The file is UTF-8 without a byte-order mark, indented with two spaces, and ends with a newline.

## 3. Progression

```json
{
  "id": "6f1c…",
  "name": "夜の 2-5-1",
  "folder": "Jazz",
  "tags": ["jazz"],
  "autoTags": ["source.midi-capture", "feature.secondary-dominant"],
  "favorite": true,
  "memo": "",
  "key": "C major",
  "bpm": 92,
  "timeSignature": "4/4",
  "lengthBars": 4,
  "line": "| Dm9 | G13 | Cmaj9 | Cmaj9 |",
  "midiFile": "midi/Jazz/夜の 2-5-1.mid",
  "chords": []
}
```

| Field | Type | `null` / empty when |
|---|---|---|
| `id` | string | never | The saved progression block's id (`block.id`), not the song's id: one song can hold several progressions. |
| `name` | string | never | The name the Deck's list and editor show. |
| `folder` | string or `null` | The progression is not in a folder (未分類), or points at a folder the Deck no longer has. |
| `tags` | string array | never (empty when the author set none) | The tags the author set on the progression (`block.tags`). |
| `autoTags` | string array | never (empty when none derive) | The tags the app derives and the Deck's list shows, minus the ones the author set by hand and minus the suppressed ones. |
| `favorite` | boolean | never | The progression's favourite state. |
| `memo` | string | never (empty string when none) | The progression's free memo. |
| `key` | string or `null` | Neither the progression's detected key nor the song's key exists. | The progression's key (`detectedKey`, else the song's `key`). |
| `bpm` | number or `null` | The progression itself has no BPM. | The progression's own BPM. A song's BPM is not substituted here. The `.mid` file uses the fallback in §6 when this is `null`. |
| `timeSignature` | string or `null` | The progression has no meter. | Such as `"4/4"`; the `.mid` file uses 4/4 when this is `null`. |
| `lengthBars` | number or `null` | The progression has no stored length. | The stored length of the progression. |
| `line` | string | never (empty string only when `chords` is empty) | See §4. |
| `midiFile` | string or `null` | The progression's chords have no exportable voicing, so no `.mid` could be written. | The path relative to the bundle folder, with `/` separators. |
| `midiSkippedReason` | string | Absent when `midiFile` is a path. | Present exactly when `midiFile` is `null`; says why the MIDI file could not be made. |
| `chords` | array | never (empty only when the progression has no chords) | The progression's chords in MIDI time order, §4. |

Not exported: practice records, analysis confidence and alternatives, analyzer versions, warnings, the source
MIDI file's name, fingerprint or asset id, text sources, and the auto-tag suppression list. Those stay in the
Deck.

## 4. Chord

```json
{
  "bar": 1,
  "beat": 1,
  "startBeat": 0,
  "durationBeats": 4,
  "label": "Dm9",
  "root": 2,
  "rootName": "D",
  "quality": "min9",
  "tensions": ["9"],
  "omissions": [],
  "altered": false,
  "bass": null,
  "bassName": null,
  "degree": "ii9",
  "pitchClasses": [2, 5, 9, 0, 4],
  "voicing": [50, 57, 60, 64, 65],
  "voicingSource": "saved"
}
```

### 4.1 Timing

`chords` is the chord order the MIDI model uses: the chords are sorted by their start, and the first chord
starts at `startBeat` 0. `startBeat` and `durationBeats` are quarter-note counts (`6/8` has 3 per bar), exactly
the values written into the `.mid` file. `bar` and `beat` are the positions stored in the Deck, kept for a
person to read: a progression that begins in the middle of a bar has `startBeat` 0 while its first chord's
`bar`/`beat` point at the original position, so `startBeat` 0 and `bar` 1 need not agree.

`line` is one line of bars over the progression's own bar range:

- a bar in which chords start lists their `label`s in start order, separated by a space (`| Dm7 G7 |`);
- a bar that only continues the previous chord is `%`;
- a bar in which nothing sounds is `N.C.`;
- bars are separated by ` | ` and the line starts and ends with `|` (`| Dm9 | G13 | Cmaj9 | Cmaj9 |`).

### 4.2 Structure

The chord's structure is written from the app's own symbol, never re-read from its text.

| Field | Type | `null` / empty when |
|---|---|---|
| `label` | string | never | The name the screen shows. |
| `root` | number 0–11 | never | C = 0. |
| `rootName` | string | never | The root's letter, spelled as the `label` spells it (`Bb7` keeps `Bb`, `A#7` keeps `A#`). When the label cannot give the spelling, the key's direction decides; without a key the flat spelling is used. |
| `quality` | string | never | One of `maj`, `min`, `dim`, `aug`, `maj7`, `min7`, `dom7`, `min7b5`, `dim7`, `maj9`, `min9`, `dom9`, `min11`, `dom13`, `sus2`, `sus4`, `dom7sus4`, `add9`, `add13`, `minMaj7`, `power`, `dom11`, `six`, `min6`, `sixNine`. |
| `tensions` | string array | never (empty when none) | One or more of `9`, `b9`, `#9`, `11`, `#11`, `13`, `b13`, `#5`. |
| `omissions` | string array | never (empty when none) | `3` and/or `5`. |
| `altered` | boolean | never | `true` for the written altered-dominant classification (`G7alt`); such a chord is not made into a MIDI file by itself. |
| `bass` | number 0–11 or `null` | The chord has no slash bass. | C = 0. |
| `bassName` | string or `null` | `bass` is `null`. | The bass's letter, spelled as the label spells it. |
| `degree` | string or `null` | The progression has no key, or the degree cannot be derived. | The degree the app displays (`ii9`, `bVIImaj7`, …). |
| `pitchClasses` | number array | never (empty only for an altered chord with no fixed tones — see below) | The chord's tones as pitch classes, starting from the root. An altered dominant has no fixed tone list in the app; the five colours its audition uses stand in (root, 3, ♭7, ♯9, ♯5). |
| `voicing` | number array or `null` | The chord has no exportable voicing. | The MIDI note numbers written into the `.mid` file, lowest first. The JSON and the MIDI file are taken from the same result. |
| `voicingSource` | string or `null` | `voicing` is `null`. | `saved`, `edited` or `generated`, as the MIDI export reports it. |

## 5. Which progressions, in what order

- The export covers exactly what the Deck shows: the current filter and search result. Rows inside a folder
  that is closed on screen are included.
- Order: the Deck folders by name, each folder's rows in the Deck's current order, then the progressions
  outside every folder (未分類) in the Deck's current order.
- A folder's right-click 「このフォルダを書き出す」 covers only that folder's shown progressions, in the same
  order.

## 6. The MIDI file

Each `.mid` is the same file the progression's 「MIDI を DAW へ」 makes (`buildProgressionMidi`). It is a
format-1 Standard MIDI File with two tracks: markers named with the chord labels, and the chord notes.

- A progression without a BPM is written at 96 BPM, the current `buildProgressionMidi` fallback; a progression
  without a meter is written in 4/4. The JSON keeps `null` for those fields rather than inventing a value.
- A chord without an exportable voicing (an altered dominant, for example) makes that progression's MIDI file
  impossible. The progression stays in the JSON with `midiFile: null` and `midiSkippedReason`; the other
  progressions are written as usual.
