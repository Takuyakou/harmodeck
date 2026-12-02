# v4.0.0 の検証

比較元は公開 v3.2.0 `47c8c21c`。リリース候補の元はローカル `master` `d2ac040a`。公開コミットは比較元を親とする 1 コミットで作り、全体テストにかけた候補ツリーと同一のツリーを使います。最終的なテストの件数・時間・配布物の値は、検証したツリーを変えないよう公開前確認(P-1)と公開後の作業報告に記録します。

## 版と保存データ

版は `package.json`、`package-lock.json` の 2 か所、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src/buildInfo.test.ts` で 4.0.0 に統一しました(詳細は [公開内容の確認](release-inclusion-audit.md) の B2)。

| 保存先・形式 | v3.2.0 → v4.0.0 | 根拠 |
|---|---|---|
| アプリ識別子(データのフォルダ) | `com.takuyakou.loopvault` のまま。アプリ名だけ **HarmoDeck** に変更 | `src-tauri/tauri.conf.json` |
| Vault `loopvault/txt-jazz-v3/data.json` | 読む `fileVersion` は **1〜4** のまま(5 以上は「新しい版」として読み取り専用)。書く値も **2**(そのまま)・**3**(分類を変えた)・**4**(フォルダか「自分で並べた順」を使った)のまま | `src/domain/schema.ts`、`src/domain/repository.ts`(L309・L329) |
| 和声ラボ `harmony-lab-v1.json` | 名前・置き場所・`fileVersion 1` のまま。**別のファイル**で、ほかの記録に触れない | `src/domain/harmonyLab/types.ts`(`HARMONY_LAB_FILE`)、`src-tauri/src/practice_storage.rs` |
| Chord Dojo `chord-dojo-v1.json` | 名前・形式のまま | `src-tauri/src/chord_dojo_storage.rs`(`PRACTICE_FILE`) |
| ガイド基礎 `guided-course-v1.json` ほか | 名前・形式のまま | `src/.../storeContract.ts`(`COURSE_STORE_FILE`) |
| `loop-vault:*` の localStorage キー | v3.2.0 の **71 種類は 1 つも消えていません**。増えたのは 5 種類だけ(`harmony-lab-flow:v1`・`master251-prefs:v1`・`midi-monitor-muted:v1`・`p26-card-preview-sound:v1`・`vault-folders-open:v1`)。どれも新しい機能のもので、既存の設定は読み方を変えていません | `git grep -o "loop-vault:..." 47c8c21c` と HEAD の突き合わせ |

## v3.2.0 のデータを v4.0.0 で開く

- 既存の互換テスト(リポジトリに入っている)を **PASS**:
  - `src/domain/repository.test.ts` の「v3.3.0: writes a Vault without folders or own order as v3.2.0 did, and one with them as v4」= **PASS**。
  - `src/domain/repository.test.ts`・`src/domain/p89DataRetention.test.ts` の 2 ファイル **22 件 = すべて PASS**。
- `src/storage/` と `src/store/` の既存の互換・移行テストは **14 ファイル 127 件 = すべて PASS**。主な物:
  - `src/storage/jazzVaultStorage.test.ts`:「retains legacy v1 oversized read-only recovery without weakening the write budget」「keeps ordinary exports byte-compatible v2 and distinguishes explicit tensions」「preserves the permanent migration copy and blocks a partial-write retry」「offers the permanent legacy copy for explicit startup recovery after interrupted migration」「points legacy-import.json at the place the restore reads it from (no doubled folder), and restores from it as before」
  - `src/storage/accuracyFirstSettings.test.ts`:「migrates the legacy accuracy-first payload and old E1 key」
  - `src/storage/preAnalysisSettings.test.ts`:「uses a V2 Low confidence bucket even when legacy numeric confidence is high」
  - `src/store/sourceBasslinePersistence.test.ts`:「keeps oversized legacy data read-only until an explicit delete yields a compliant Vault」
  - `src/store/vaultStore.test.ts`(40 件):「round-trips an authored 150-bar eight-slot chart through Vault v2 and practice」ほか
- 個人の AppData は使いません。

## 依存の監査

- npm:`npm run security:audit`(全依存と本番依存)とも **0 件**。
  - 準備中に dev 専用の 2 件が出ていたため、**同じメジャー内の修正版**へ上げました(`npm audit fix`):`cross-spawn 7.0.6 → 7.1.2`(critical、eslint 経由)・`ws 8.21.0 → 8.23.1`(high、jsdom 経由)。`package-lock.json` の差分はこの 2 パッケージの 6 行ずつだけです。
  - 本番依存だけの監査は、上げる前も後も **0 件**です(配布する EXE には node_modules を入れません)。
- Rust:`cargo audit --file src-tauri/Cargo.lock`(リポジトリの一番上、`.cargo/audit.toml` の理由つき ignore 込み)で **exit 0**(484 クレート、Advisory DB 1,594 件を読み込み、脆弱性の指摘なし)。
- 公開リポジトリに開いている RUSTSEC の Issue は **0 件**(P-1 に `gh issue list --state open` の結果を記録します)。

## 公開内容・個人情報

[公開内容の確認](release-inclusion-audit.md) に記録します。

## 最終ゲート(B8)

`release/v4.0.0` の HEAD で、型検査(アプリ・E2E)・lint・`validate:docs-layout`・`security:scan`・`cargo test --locked`・`test:full:all` を実行します。落ちたテストがあれば単独 3 回で切り分け、通った件数と時間は P-1 に記録します。**B8 を通した後にツリーは変えず**、そのツリーから配布物を作ります。
