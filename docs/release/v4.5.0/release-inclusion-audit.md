# v4.5.0 公開内容の確認

対象はローカル `master` `0f63abc5` から作ったリリース候補（`release/v4.5.0`）。V450-U1〜U4 と、和声ラボのウォームアップの画面の追加改修（`feat/warmup-layout`）が入っています。リリースの回で、再生し直しのクリック音の直し（`ba572305`）・テストの待ち方の直し（`126809fd`）・版の番号（`bff4247b`）を足しました。公開版の比較元（`$originHead`）は `origin/master` の **`cf4dcdac`**（HarmoDeck v4.4.0）で、前の版のコードは `803a1f76` です。

## 版とアプリ名（B2）

6 ファイルとも **4.5.0**、アプリ名は **HarmoDeck** です（`bff4247b`）。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.5.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.5.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.5.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.5.0"` |

NSIS/WiX の日本語設定と A-1 BMP 4 枚は v4.4.0 のまま、`identifier` も変わっていません。`package.json` の依存と `src-tauri/Cargo.toml` の依存・機能は、v4.4.0 から変えていません。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: `prepare.mjs` の確かめの中で、リリースノートの文と合わせて見ます。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` と `.wasm` は **0 件**。
- v4.4.0（`803a1f76`）からの削除は **0 件**。
- 足したファイルは、和声ラボのウォームアップの部品と記録の読み書き（`src/views/chord-dojo/harmony-lab/` の `WarmupLayout`・`WarmupModel`・`warmupModelPlayback`・`loop24FingerLabels`・`harmonyLabFileStore` とそのテスト・`warmupLayout.css`）・「続きから」の帯のテスト（`src/components/ui/ResumeBand.test.tsx`）・e2e の spec 5 つ（`e2e/v450-*`・`e2e/warmup-layout.spec.ts`）です。音のファイル（`.wav` など）と画像の追加はありません。
- 作者の音源の名前は、追跡ファイルに **0 件**（`prepare.mjs` の言葉の一覧でも見ます）。

## 保存の形の確かめ

- 和声ラボの記録 `harmony-lab-v1.json` は、v4.4.0 と同じ `fileVersion: 3` のままです。記録の型と読み込み（`src/domain/harmonyLab/`）と Rust 側（`src-tauri/src/`）は、v4.4.0 から変わっていません。
- `loop-vault:*` の保存キーは、アプリのコード（テストを除く）で v4.4.0 と同じ集合です。増えた保存キーはありません。
- `identifier`・AppData の `loopvault`・`loop-vault:*` の名前は変えていません。

## 文書

- `docs/release/v4.5.0/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）と `CHANGELOG.md` の 4.5.0。
- README は変えていません。技術構成の表に変わった物がないためです。写真も替えていません。
