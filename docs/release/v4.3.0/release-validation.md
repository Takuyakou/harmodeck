# v4.3.0 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.3.0`（ローカル `master` `b5802cb0` から）。比較元は `origin/master` `a09eb701`（v4.2.0）。

## FULL（AGENTS.md の 7）

- HEAD **`220a95c9`**（0. の名前消しと、REL2b/REL2c/REL2d の直しの後。作業ツリーはきれい）で `npm run test:full:all` を 1 回。
- **PASS**（`FULL-ALL: PASS — 1771.7s`、終了コード 0）。
  - 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（56/56）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript すべて PASS。
  - **Vitest full: PASS 7567 / 7568**（1 つは元からの skip/todo）。
  - **Playwright full (all light): PASS 1649 / 1659（10 は元からの skip）**・1270 秒。
  - **Playwright heavy pass: PASS 97 / 97**・198.7 秒。
  - 最後の `git diff --check`（`master...HEAD` と `HEAD`）と、追跡 PNG が FULL 中に変わっていないことの検査も PASS。
- この FULL の後は、版（4.3.0）と文書・写真しか変えていません。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Vault の `fileVersion` 1・`harmony-lab-v1.json`・すべての `loop-vault:*` キーは v4.2.0 から変えていません。
- 新しく増えた保存キーは **`loop-vault:bass-practice-timbre:v1`**（Bass practice の指弾き・ピックの選択）だけです（`src/features/bass-practice/application/freepatsBassSettings.ts`）。`git diff a09eb701..HEAD -- src` で `loop-vault:` から始まる新しいキーはこれ 1 つです。
- 流したテスト（**PASS**）: `npx vitest run src/storage src/store src/domain/harmonyLab src/domain/customDrill/records.test.ts` → **260 passed・1 todo**。
- v4.2.0 のデータを読めない形は見つかっていません。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（Tracked security scan PASS・出力は伏せ字） |
| `npm run security:audit` | **PASS**（`npm audit --audit-level=high` と `--omit=dev`。low 1 件は開発用の依存の奥で、high 以上は 0） |
| `cargo audit --file src-tauri/Cargo.lock`（cargo-audit 0.22.2） | **EXIT=0**・1 件の allowed warning（`pin-project-lite` の yanked。これまでどおり許容） |

## 最後の全部のゲート（B8）

`release/v4.3.0` の HEAD で、型検査（アプリ・E2E）・`npm run lint`・`npm run validate:docs-layout -- --release`・`npm run security:scan`・`cargo test --manifest-path src-tauri/Cargo.toml --locked`・`npm run test:full:all` を実行し、すべて PASS を確かめています。

- `validate:docs-layout -- --release` は監査 1 回目（文書の後）と、`prepare.mjs` の中（2・3 回目）と、`publish.mjs` の前（4 回目）に流します。**流せない時はそこで止まり**、通常モードやほかの検査・手で grep した物で代わりにしません。

## 依頼の外で変えた物

- `src/buildInfo.test.ts` の `RELEASE_VERSION` を 4.3.0 にしました（版を持つ 6 つ目のファイル。v4.2.0 の監査と同じ扱い）。
- `docs/images/README.md` に v4.3.0 の撮影の記録を足しました（写真 2 枚を撮り直したため）。
