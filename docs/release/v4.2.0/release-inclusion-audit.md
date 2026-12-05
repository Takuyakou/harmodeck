# v4.2.0 公開内容の確認

対象はローカル `master` `89d55f6a` から作ったリリース候補（`release/v4.2.0`）。公開版の比較元（`$originHead`）は `origin/master` の **`746cbb55`**（`HarmoDeck v4.1.0`）。

## 版とアプリ名（B2）

6 ファイルとも **4.2.0**、アプリ名は **HarmoDeck** です。`npx vitest run src/buildInfo.test.ts` は **PASS（2 件）**。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（先頭・`packages[""]`） | `4.2.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.2.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.2.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.2.0"` |

NSIS/WiX の日本語設定（`languages: ["Japanese", "English"]`・`displayLanguageSelector: false`・`wix.language: "ja-JP"`）と A-1 BMP 4 枚は v4.1.0 のまま維持しています。`identifier` も変わっていません。

## 公開する中身の監査（B6）

- `npm run validate:docs-layout -- --release`: **PASS**（追跡テキスト 4348 ファイル、公開語 14 語）。
  - 途中で 1 件 FAIL した: `docs/release/v4.1.0/release-inclusion-audit.md` 45 行目に**実際のユーザー名を含むパス**が記録として残っていた。その 1 か所を `C:\Users\<name>` に伏せた（記録の意味は変えていない）。
- `git ls-files` に `reference-notes`・`P27-reference`・`key-compare`・`p89-generated`・`p12-generated`・`master-repeat` は **0 件**（`src/domain/earPractice/question.ts` などの `question` はアプリのファイル）。
- 個人のパス（`C:\Users\<実名>`・`D:\dev\`）の追跡ファイル内の出現は **0 件**。
- `git diff --diff-filter=D --name-status 746cbb55 HEAD` に**削除は無し**（整理だけの削除は今回無い）。
- 一時の撮影スクリプト・`key-compare` の比べは、どれも `p89-generated/`・`p12-generated/`・`D:\dev\lv-handoff\` の外に置いていて、追跡していない。
