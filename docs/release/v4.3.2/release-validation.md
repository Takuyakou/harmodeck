# v4.3.2 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.3.2`（ローカル `master` `31f830bc` から）。比較元は `origin/master` `1231ce36`（HarmoDeck v4.3.1）。

## FULL（AGENTS.md の 7）

`npm run test:full:all` を HEAD **`31f830bc`** で 1 回流しました（作業ツリーは変更なし）。

- ビルドの同一性: `build identity: PASS — dist is the fixture build of 31f830bc`。
- 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（57/57）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript は、すべて PASS。
- **Vitest full: PASS 7715 / 7719**（残りは元からの todo と skip）。
- **Playwright full (all light)**: 1783 passed / 2 failed / 10 skipped。赤は次の 2 つで、どちらもその spec だけを同じ fixture のビルドで 2 回流しました。
  - `v431s-voicing-card-clicks` V431s C（ピアノ 50ms のプツ 1）: 2 回とも緑。揺れとして通しました。
  - `v431s-menu-common-bpm` V431s D（1 回目は Voicing Loop 60 の録音の切れ目、流し直しの 1 回目は Deck 180 でカードの光が音とずれる）: 1 回赤・1 回緑。V431s D は v4.3.3 への持ち越しです。
- **Playwright heavy pass**（`--workers=2`）: **PASS 97 / 97**。
- **Playwright real-time audio**（`--workers=1`）: **PASS 16 / 16**。
  - FULL は light が赤だとそこで終わるので、この 2 段は同じ HEAD・同じ fixture のビルドで、FULL と同じ spec の一覧・ワーカー数で別に流しました（ビルドの同一性は PASS）。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Vault の `fileVersion` 1・`harmony-lab-v1.json`・すべての `loop-vault:*` キーは v4.3.1 から変えていません。画面の「Vault」を「Deck」にしたのは見える文字だけで、`data-nav`・保存キー・ファイル名は `vault` のままです。
- `git diff 6311b674..HEAD -- src` に、新しい `loop-vault:` のキーはありません。
- 新しい版で書かれた練習のファイル（`practice-v1.json`）は、直したり書いたりせずにそのまま返し、画面は前のとおり読むだけで開きます。保存の途中で止まった入れ替えの戻しと保存でも、新しい版の中身を残します。
- 流したテスト（**PASS**）: `npx vitest run src/storage src/store src/domain/harmonyLab src/domain/customDrill/records.test.ts src/features/bass-practice` → **860 passed・1 todo**。`cargo test --manifest-path src-tauri/Cargo.toml --locked` → **65 passed**。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（`prepare.mjs` の 7 つの確かめの中） |
| `npm run security:audit` | **PASS**（high 以上は 0。low 1 件は開発用の依存の奥） |
| `cargo audit --file src-tauri/Cargo.lock`（cargo-audit 0.22.2） | **EXIT=0**・脆弱性 0 |

- 本番の CSP から開発用の住所（`localhost:1420`）を外し、`tauri dev` には `devCsp` で同じ方針と開発用の住所を渡します。
- WebView2 のマイクの許可は、アプリ自身の画面（`http://tauri.localhost`・`tauri://localhost`、デバッグのビルドでは開発用の住所も）だけに出します。
- `publish.mjs` は、最初の push の前と上げる直前に、3 つのファイルをもう一度 SHA-256 にかけて `SHA256SUMS` と照らし合わせます。

## 依頼の外で変えた物

- `scripts/release/prepare.mjs`・`publish.mjs`: `lv-handoff` の場所を、git の共通フォルダ（本体の checkout の `.git`）から決めるようにしました（`0091a917`）。
  - worktree をリポジトリの中（`.worktrees/rel432`）に作ったため、前の `resolve(root, "..", "lv-handoff")` では `.worktrees/lv-handoff` を指していました。本体の checkout とその横の worktree では、前と同じ `D:\dev\lv-handoff` になります。検査は変えていません。
- FULL のビルドでは、`ESBUILD_BINARY_PATH` でローカル master の木の `esbuild.exe` を使いました（V431 と同じ環境の問題）。
  - この worktree の `esbuild.exe` は、中身が同じ（SHA-256 一致）です。それでも、そのパスから動かすと、一時ファイルの削除が `Access is denied` で止まりました。
  - 検査の中身は変えていません。
