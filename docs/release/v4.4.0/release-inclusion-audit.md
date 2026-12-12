# v4.4.0 公開内容の確認

対象はローカル `master` `abe8c5a8` から作ったリリース候補（`release/v4.4.0`）。FULL の 1 回目の後に、赤の直し 4 commit（テスト 3 つ・アプリの CSS 1 つ。`release-validation.md`）を足し、FULL の 2 回目の後に版の番号（`76537ee9`）を足しました。公開版の比較元（`$originHead`）は `origin/master` の **`53ff231c`**（HarmoDeck v4.3.3）です。v4.3.4 は出していないので、4.3.4 の項はありません（V434 と V440 の全部をこの版に入れました）。

## 版とアプリ名（B2）

6 ファイルとも **4.4.0**、アプリ名は **HarmoDeck** です（`76537ee9`）。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.4.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.4.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.4.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.4.0"` |

NSIS/WiX の日本語設定と A-1 BMP 4 枚は v4.3.3 のまま、`identifier` も変わっていません。`package.json` の依存と `src-tauri/Cargo.toml` の依存・機能は、v4.3.3 から変えていません。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（`prepare.mjs` の 7 つの確かめの中で、リリースノートの文と合わせて見ます）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` と `.wasm` は **0 件**。
- v4.3.3（`8d811595`）からの削除は **0 件**。
- 足したファイルは、設計の文書 2（`docs/designs/v4.4.0-*`）・和声ラボの 10トライアドと24調ループ（`src/domain/harmonyLab/`・`src/views/chord-dojo/harmony-lab/`）・MIDI と文字の読み取りの上限のテスト（`src/domain/`）・ビルドの旗（`src/security/buildFlags.ts`）・リリースと staged の確かめのテスト（`scripts/`）・e2e の spec です。音のファイル（`.wav` など）と画像の追加はありません。
- 作者の音源の名前は、追跡ファイルに **0 件**（`prepare.mjs` の言葉の一覧でも見ます）。

## 保存の形の確かめ

- 和声ラボの記録 `harmony-lab-v1.json` は `fileVersion: 3` になりました（`tenTriadKeys`・`tenTriadLastKey`・`loop24Keys`・`loop24LastKeyId`）。v4.3.3 の記録（1・2）は、開くと 3 へ引き継ぎます。
- v4.3.3 のコード（`8d811595`）で `fileVersion: 3` を読むと、`parseHarmonyLab` が `future-version` を返し、「和声ラボの記録は新しい版の形式です。この記録を保持しています。」で読み込みを止めます。Rust 側も、3 の記録は書き換えずに残し、保存を断ります（`harmony_lab_preserves_future_version_without_overwriting`）。
- `loop-vault:*` の保存キーは、v4.3.3 から 3 つ増えました（`loop-vault:harmony-lab-loop24-fingering:v1`・`loop-vault:harmony-lab-loop24-guide:v1`・`loop-vault:harmony-lab-loop24-mode:v1`）。ほかは変えていません。
- `identifier`・AppData の `loopvault`・`loop-vault:*` の名前は変えていません。

## 文書

- `docs/release/v4.4.0/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）と `CHANGELOG.md` の 4.4.0。
- README は変えていません。技術構成の表は大きい版（Tauri 2・Vite 7・React 18）だけを書いていて、この版で変わった物がないためです。写真も替えていません。
