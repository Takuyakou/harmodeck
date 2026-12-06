# v4.3.0 公開内容の確認

対象はローカル `master` `b5802cb0` から作ったリリース候補（`release/v4.3.0`。FULL を通した HEAD は `220a95c9`、版と文書を足した後の HEAD は別に記録します）。公開版の比較元（`$originHead`）は `origin/master` の **`a09eb701`**（`HarmoDeck v4.2.0`）。

## 版とアプリ名（B2）

6 ファイルとも **4.3.0**、アプリ名は **HarmoDeck** です。`npx vitest run src/buildInfo.test.ts` は **PASS（2 件）**。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.3.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.3.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.3.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.3.0"` |

NSIS/WiX の日本語設定（`languages: ["Japanese", "English"]`・`displayLanguageSelector: false`・`wix.language: "ja-JP"`）と A-1 BMP 4 枚は v4.2.0 のまま維持しています。`identifier` も変わっていません。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（追跡テキスト 4380 ファイル、公開語 18 語）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` は **0 件**（`src/domain/earPractice/question.ts` などの `question` はアプリのファイル）。
- 個人のパス（`C:\Users\<実名>`・`D:\dev\`）の追跡ファイル内の出現は **0 件**。
- `git diff --diff-filter=D --name-status a09eb701 HEAD` の削除は **30 件**で、すべて **FreePats のベース音（`src/features/bass-practice/assets/freepats-bass-yr/` の 28 ファイル）と `scripts/render-freepats-bass-ab.mjs`** です。前のベースの音を外し、作者が作った物理モデリング音源で書き出した音に差し替えたためです。ほかの削除はありません。
- `.wasm` の追跡ファイルは **0 件**。3 つの配布ファイルの検査は `prepare.mjs` が行います（4. で記録）。
- 作者の音源の名前は、追跡ファイル・`dist/`・配布ファイルのどれにも **0 件**（0. で消し、`prepare.mjs` の言葉の一覧でも見ています）。
- 一時の撮影スクリプト・比べの道具は `p89-generated/`・`D:\dev\lv-handoff\` の外に置いていて、追跡していません。

## 文書

- `docs/release/v4.3.0/` の 4 つ（このファイル・`release-notes.md`・`release-assets.md`・`release-validation.md`）。
- `CHANGELOG.md` の 4.3.0、`README.md`/`README.en.md` の技術構成・ライセンス・音の説明、写真 2 枚（Bass Practice のホーム・Custom Drill の練習）。
- 監査 1 回目は文書を書いた後に、`--text-file docs/release/v4.3.0/release-notes.md --text "HarmoDeck v4.3.0"` を付けて流します（記録は `release-validation.md`）。
