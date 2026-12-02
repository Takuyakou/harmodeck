# v4.1.0 公開内容の確認

対象はローカル `master` `33bf58b5` から作成したリリース候補。公開側の比較元は `origin/master` の `9034d32b`。

## 版とアプリ名（B2）

6 ファイルとも **4.1.0**、アプリ名は **HarmoDeck** です。`npx vitest run src/buildInfo.test.ts` は **PASS（2 件）**。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`（L3・L9） | `4.1.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`（`loop-vault`） | `4.1.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.1.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.1.0"` |

NSIS/WiX の日本語設定（`languages: ["Japanese", "English"]`・`displayLanguageSelector: false`・`wix.language: "ja-JP"`）と A-1 BMP 4 枚は v4.0.0 のまま維持しています。

## データの引き継ぎ（B4）

- アプリ識別子 `com.takuyakou.loopvault`、AppData の `loopvault`、Vault の `fileVersion` 1〜4、`harmony-lab-v1.json`、すべての `loop-vault:*` キーは v4.0.0 から変更していません。
- `git diff 33bf58b5 -- src/storage src/store src/domain/harmonyLab` は **空**（保存形式・互換コードに差分なし）。`tauri.conf.json` の差分は `version` の 1 行だけです。
- `src/storage`・`src/store`・`src/domain/harmonyLab/__tests__/v410-01-contracts.test.ts` の **15 ファイル 135 件 = すべて PASS**。主な物:
  - `src/store/vaultStore.test.ts`：「enters readonly mode for future fileVersion」「round-trips an authored 150-bar eight-slot chart through Vault v2 and practice」「P26 C5: creates, renames and deletes one-level folders and keeps the rows on delete」ほか
  - `src/storage/jazzVaultStorage.test.ts`：旧 v1 の読み取り専用復元、v2 のバイト互換、恒久移行コピー
  - `src/storage/accuracyFirstSettings.test.ts`・`preAnalysisSettings.test.ts`：旧設定の移行
  - `src/domain/harmonyLab/__tests__/v410-01-contracts.test.ts`：「keeps an old Unit 5 record (three drills) and shows the new fourth as untouched」を含む
- 個人の AppData は使いません。

## 公開側にだけ残っているファイル（B6）

`git diff --diff-filter=D --name-status 9034d32b HEAD` の **4 件**。すべて v4.1 の整理で意図して消した物です。

| 公開側にだけ残っているファイル | 件数 | 扱い |
|---|---|---|
| `src/views/DetailView.tsx`・`src/views/DetailView.test.tsx`・`src/views/DetailView.save-policy.test.tsx` | 3 | V410-01 S1 で旧詳細画面を撤去し、進行ページと Vault のプレビューへ一本化 |
| `src/components/correction-workspace/SectionSaveDialog.tsx` | 1 | V410-01-fix-1 で「区切りごとに保存」を廃止し、フォーム名を使う 1 クリック保存へ統一 |

`ProgressionAdvancedView` は比較元 `9034d32b` の時点ですでに存在せず、削除差分には出ません。

## 個人情報・実機・画像の確認（B6）

| 確認対象 | 結果 |
|---|---|
| `reference-notes` / `P27-reference` | `git ls-files` に **0 件**。和声ラボの元資料は追跡ツリーに入っていません。 |
| 実際の開発機パス・ユーザー名 | `git grep 'C:\Users\USERNAME'`・`git grep 'Loop Vault-(dev|rel410|v410)'` とも **0 件**。`AGENTS.md` の `C:\Users\<name>` は書き方の例、テストの `C:/Users/<username>/private.mid` は検査用の架空パスです。`D:\dev\lv-handoff\...` はリポジトリ外の記録にのみ現れます。 |
| 実録音・私物 MIDI | 追跡している音声は Salamander Piano 8・FreePats Bass 25 の **33 個**（同梱音源）のみ。`.mid` / `.midi` の追跡ファイルは **0 件**。録音・私物 MIDI はありません。 |
| 一時撮影スクリプト | `git ls-files` に `docs-shots`・`render-icon`・`*.tmp.*` は **0 件**。V410-02 の撮影スクリプトは実行後に削除済み。 |
| README 画像・ビジュアル基準 | 合成データのみ。新しい 1-B ロゴとチェック修正を反映したビジュアル基準 8 枚も合成データの画面です。 |
| 公開できない言葉 | `npm run validate:docs-layout -- --release` は **`.local/publish-words.txt` が無いため実行できず**（`FAIL — --release needs .local/publish-words.txt`）。通常モードは **PASS**（語リストが無いため語検査のみ skip）。公開用コミットのメッセージと About 欄の語は、公開側の確認時に人間の手元で確かめてください。 |
