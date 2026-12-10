# v4.3.2 公開内容の確認

対象はローカル `master` `31f830bc` から作ったリリース候補（`release/v4.3.2`）。FULL の後に、リリースのスクリプトの直し（`0091a917`）と版の番号（`478af877`）を足しました。文書を足した後の HEAD は別に記録します。公開版の比較元（`$originHead`）は `origin/master` の **`1231ce36`**（HarmoDeck v4.3.1）です。

## 版とアプリ名（B2）

6 ファイルとも **4.3.2**、アプリ名は **HarmoDeck** です（`478af877`）。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.3.2` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.3.2` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.3.2"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.3.2"` |

NSIS/WiX の日本語設定と A-1 BMP 4 枚は v4.3.1 のまま、`identifier` も変わっていません。`tauri.conf.json` の変更は、本番の CSP から開発用の住所を外し、開発用の `devCsp` に分けた所だけです。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（`prepare.mjs` の 7 つの確かめの中で、リリースノートの文と合わせて見ます）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` は **0 件**。
- `git diff --diff-filter=D --name-status 6311b674 HEAD` の削除は **0 件**。
- v4.3.1（`6311b674`）から足したファイルは 33 件で、e2e の spec 16 と比べの値 1（`e2e/baselines/v432-vl-v430.json`）・`scripts/v432-f/` の測り 2・`src/audio/` のテスト 2・`src/components/` 4（共通の右クリックの窓・ダイアログの後ろのキーの止め方とそのテスト・テキストの再生の線のテスト）・`src/liveMidi/` のテスト 1・`src/storage/` のテスト 1・`src/testing/` 1（エレピの音を測る部品）・`src/views/chord-dojo/` 5（ドリルの判定の様子とそのテスト・練習の画面の揺れのテスト・Harmony Lab の声の動きのテスト）・`src/views/vault/` のテスト 1 です。音のファイル（`.wav` など）と画像の追加はありません。
- `.wasm` の追跡ファイルは **0 件**。3 つの配布ファイルの検査は `prepare.mjs` が行います。
- 作者の音源の名前は、追跡ファイルに **0 件**（`prepare.mjs` の言葉の一覧でも見ます）。

## 文書

- `docs/release/v4.3.2/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）と `CHANGELOG.md` の 4.3.2。
- README の「Vault」は、V432-2（U16）で「Deck」に直してあります。技術構成の表は大きい版（Tauri 2・Vite 7・React 18）だけを書いていて、この版で変わった物がないので変えていません。
