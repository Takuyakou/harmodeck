# v4.3.3 公開内容の確認

対象はローカル `master` `b93b2ae1` から作ったリリース候補（`release/v4.3.3`）。FULL の前に、FULL の赤の直し 10 commit（テストと基準の画像、アプリの不具合 4 つ。`release-validation.md`）を足し、後に版の番号（`12bbac9a`）を足しました。公開版の比較元（`$originHead`）は `origin/master` の **`4055b3f5`**（HarmoDeck v4.3.2）です。

## 版とアプリ名（B2）

6 ファイルとも **4.3.3**、アプリ名は **HarmoDeck** です（`12bbac9a`）。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.3.3` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.3.3` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.3.3"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.3.3"` |

NSIS/WiX の日本語設定と A-1 BMP 4 枚は v4.3.2 のまま、`identifier` も変わっていません。`src-tauri/Cargo.toml` に足した物は、Windows の `Win32_System_SystemInformation` の機能 1 つ（Deck の書き出しのフォルダの名前に使う時計）です。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（`prepare.mjs` の 7 つの確かめの中で、リリースノートの文と合わせて見ます）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` と `.wasm` は **0 件**。
- v4.3.2（`a9e3e9e0`）からの削除は、音量の部品を作り直した 2 ファイル（`src/components/GlobalMidiMonitorMuteButton.tsx`・`src/hooks/useMasterVolume.ts`）だけです。
- 足したファイルは 54 件で、e2e の spec・`docs/contracts/harmodeck-progressions-v1.md`・`src-tauri/src/progression_bundle.rs`・音量の部品（`src/audio/`）・まとめて保存の部品（`src/components/capture/`・`src/domain/`・`src/views/capture/`）・Deck の書き出し（`src/views/vault/`）とそのテストです。音のファイル（`.wav` など）の追加はありません。
- 作者の音源の名前は、追跡ファイルに **0 件**（`prepare.mjs` の言葉の一覧でも見ます）。

## Deck の書き出しの取り決め

`docs/contracts/harmodeck-progressions-v1.md` は、Deck の書き出しが出す物（`format`・`version`・`exportedAt`・`app`・進行と和音の欄・フォルダの作り方）と、`src/views/vault/deckExport.ts` と `src-tauri/src/progression_bundle.rs` の単体テスト・`e2e/v433-u18-deck-export.spec.ts` で合っていることを、FULL で確かめました（`app.version` は、アプリの版 `package.json` の値が入ります）。

## 文書

- `docs/release/v4.3.3/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）と `CHANGELOG.md` の 4.3.3。
- README は変えていません。技術構成の表は大きい版（Tauri 2・Vite 7・React 18）だけを書いていて、この版で変わった物がないためです。
