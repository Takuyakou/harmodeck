# v4.3.1 公開内容の確認

対象はローカル `master` `4051dd43` から作ったリリース候補（`release/v4.3.1`）。FULL の後に、テスト 1 つの直し（`7646ba66`）と serde_json・serde の更新（`5963ab97`）を足しました。版と文書を足した後の HEAD は別に記録します。公開版の比較元（`$originHead`）は `origin/master` の **`462b818b`**（v4.3.0 の文書の直し）です。

## 版とアプリ名（B2）

6 ファイルとも **4.3.1**、アプリ名は **HarmoDeck** です（版は V431 の `32dbb84c` で上げています）。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.3.1` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.3.1` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.3.1"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.3.1"` |

NSIS/WiX の日本語設定と A-1 BMP 4 枚は v4.3.0 のまま、`identifier` も変わっていません。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（追跡テキスト 4420 ファイル、公開語 18 語）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` は **0 件**。
- `git diff --diff-filter=D --name-status 462b818b HEAD` の削除は **0 件**。
- 足したファイルは 40 件で、e2e の spec 19・`scripts/build-identity*.mjs` 2・`src/audio/` 9（音の時計・MIDI の強さ・自分で弾いた音の頭打ちとそのテスト）・`src/testing/` 7（テストで音と線を測る部品）・`src/features/bass-practice/domain/` のテスト 1・`src/views/vault/` 2（共通 BPM の切り替えで鳴っている和音から鳴らし直す）です。音のファイル（`.wav` など）の追加はありません。
- `.wasm` の追跡ファイルは **0 件**。3 つの配布ファイルの検査は `prepare.mjs` が行います。
- 作者の音源の名前は、追跡ファイルに **0 件**（`prepare.mjs` の言葉の一覧でも見ます）。

## 文書

- `docs/release/v4.3.1/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）と `CHANGELOG.md` の 4.3.1。
- README は変えていません。技術構成の表は大きい版（Tauri 2・Vite 7・React 18）だけを書いていて、この版で変わった物がないためです。写真も、この版で README の写真に写る画面の見た目は変わっていないので撮り直していません。
