# v4.1.0 の検証

比較元は公開 v4.0.0 `9034d32b`。リリース候補の元はローカル `master` `33bf58b5`。公開コミットは比較元を親とする 1 コミットで作り、全体テストにかけた候補ツリーと同一のツリーを使います。最終的なテストの件数・時間・配布物の値は、検証したツリーを変えないよう公開前確認（P-1）と公開後の作業報告に記録します。

## 版と保存データ

版は `package.json`、`package-lock.json` の 2 か所、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src/buildInfo.test.ts` で 4.1.0 に統一しました（詳細は [公開内容の確認](release-inclusion-audit.md) の B2）。

| 保存先・形式 | v4.0.0 → v4.1.0 | 根拠 |
|---|---|---|
| アプリ識別子（データのフォルダ） | `com.takuyakou.loopvault` のまま | `src-tauri/tauri.conf.json` |
| Vault `loopvault/txt-jazz-v3/data.json` | 読む `fileVersion` は **1〜4** のまま。書く値も 2/3/4 のまま | `src/domain/schema.ts`、`src/domain/repository.ts` |
| 和声ラボ `harmony-lab-v1.json` | 名前・置き場所・`fileVersion 1` のまま。Unit 5/18/19 の追加は未知の課題を「未着手」として扱うだけ | `src/domain/harmonyLab/types.ts`、`src/domain/harmonyLab/records.ts` |
| Chord Dojo・ガイド基礎などの練習記録 | 名前・形式のまま | `src-tauri/src/chord_dojo_storage.rs`、`src/features/.../storeContract.ts` |
| `loop-vault:*` の localStorage キー | v4.0.0 のキーを削除・改名していない（`git diff 33bf58b5 -- src/storage src/store` は空） | `git diff` |

## v4.0.0 / v3.3.0 のデータを v4.1.0 で開く

- 既存の互換テスト（リポジトリに入っている）を **PASS**:
  - `src/domain/repository.test.ts` の v3.3.0 → v3.2.0 形式の往復、Vault v2 の 150 小節・8 スロットの往復
  - `src/storage/jazzVaultStorage.test.ts` の旧 v1 読み取り専用復元・恒久移行コピー・v2 バイト互換
  - `src/storage/accuracyFirstSettings.test.ts`・`preAnalysisSettings.test.ts` の旧設定移行
  - `src/domain/harmonyLab/__tests__/v410-01-contracts.test.ts` の「旧 Unit 5 の 3 課題だけの記録を残し、追加された 4 課題目を未着手で表示する」
- `src/storage/`・`src/store/`・`v410-01-contracts.test.ts` の **15 ファイル 135 件 = すべて PASS**。
- 個人の AppData は使いません。

## 依存の監査

- npm: `npm run security:scan` = **PASS**。`npm run security:audit`（全依存・本番依存）とも **0 件**。
- Rust: `cargo audit`（`src-tauri` で実行）は **exit 0**。RustSec の **警告 11 件**（unmaintained / unsound の推移依存）はあるが、脆弱性の指摘はありません。同一メジャー内で直らない重大な新規脆弱性はありません。
- `cargo audit` は `src-tauri/Cargo.lock` を読むため、リポジトリ直下ではなく `src-tauri` で実行しました。

## 公開内容・個人情報

[公開内容の確認](release-inclusion-audit.md) に記録します。

## 最終ゲート（B8）

`release/v4.1.0` の HEAD で、型検査（アプリ・E2E）・lint・`validate:docs-layout`（通常モード。`--release` は `.local/publish-words.txt` 不在のため実行不可）・`security:scan`・`cargo test --locked`・`test:full:all` を実行します。落ちたテストがあれば単独 3 回で切り分け、通った件数と時間は P-1 に記録します。**B8 を通した後にツリーは変えず**、そのツリーから配布物を作ります。
