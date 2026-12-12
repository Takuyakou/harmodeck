# v4.4.0 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.4.0`（ローカル `master` `abe8c5a8` から）。比較元は `origin/master` `53ff231c`（HarmoDeck v4.3.3）で、前の版のコードは `8d811595`。この回は **全部の spec** を流しました（V434 と V440 の各回は、変えた画面の spec だけを流していたため）。

## FULL（AGENTS.md の 7）

`npm run test:full:all` を 2 回流しました。ビルドの同一性は、2 回とも PASS（dist は、1 回目は `abe8c5a8`、2 回目は `90f51572` の fixture のビルド）。

- 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（57/57）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript は、2 回ともすべて PASS。
- **Vitest full: 2 回とも PASS 8066 / 8068**（残りは元からの todo と skip）。
- **Playwright full (all light)**（全 spec。skip 10 は元から）:

| 回 | HEAD | 結果 | 赤 |
|---|---|---|---|
| 1 | `abe8c5a8` | 1849 passed / 8 failed / 10 skipped | 下の 5 件＋揺れ 3 件（`v431a-end-scrollbar`・`v431c-chord-changes`・`v432-vl-sweep`） |
| 2 | `90f51572` | 1855 passed / 2 failed / 10 skipped | `v432-vl-sweep`（電気ピアノ 160 BPM）・`v433-fix3-first-play` |

- 1 回目の赤 8 件のうち、`v431a-end-scrollbar`・`v431c-chord-changes`・`v432-vl-sweep` の 3 件は、単独で 2 回流して 2 回とも緑（揺れ）。残りの 5 件（`correction-workspace`・`p19-voicing-drill`・`ui-01-dojo-polish` の 2 サイズ・`v432-u13-primary-hover`）は、単独で 2 回流しても 2 回とも赤で、v4.3.3 では緑だった物です。1 件ずつ見分けて直しました（4 commit。`f42db3cc`・`7b8ab094`・`a1a3ff02`・`90f51572`）。
  - アプリの不具合 1 つ: 和声ラボの日課カードに乗せた時の見た目が、指示書（V440-U2 3.3）と違い、枠の色を変えるだけだった。地を `--lv-well-hover` にし、内側に 1px の線を練習の色で引く形に直した（CSS のみ。`90f51572`）。
  - 作者決定の変更に期待が追いついていなかった物 3 つの spec（4 件）: 確認の窓の Enter がフォーカス中のボタンに効く（V434-R H-43）・同じ鍵の Note On が 2 回来ても Note Off 1 回で離れる（V434-R M-05）・「前回のつづき」が上の帯になり日課 3 枚が 1 行に並ぶ（V440-U2 3.1。2 サイズ）。指示書の値に合わせて書き直しました（コメントに `V440-REL` と理由）。期待を緩めてはいません。
- 2 回目の赤 2 件は、その 2 つの spec だけを単独で 2 回流して 2 回とも緑（14 件ずつ）。揺れとして通しました。
- **Playwright heavy pass**（`--workers=2`）: 別に流して **PASS 97 / 97**（1 回目の流しでは `phase13-1-bass-ui` が 1 件赤。単独で 1 回と 8 回くり返しの計 9 回、heavy を流し直して 97 件、どれも緑。負荷の揺れ）。
- **Playwright real-time audio**（`--workers=1`）: 別に流して **PASS 16 / 16**（2 回とも）。
  - FULL は light が赤だとそこで終わるので、この 2 段は同じ HEAD・同じ fixture のビルドで、FULL と同じ spec の一覧・ワーカー数で別に流しました（ビルドの同一性は PASS）。
- 持ち越し（`p23-23a-ear-stage` の C5/C6・`v433-b3-first-chord` の境目）は、この回は 2 つとも緑でした。V434・V440 で足した spec（`e2e/v434-*`・`e2e/v440-*`）は、揺れも含めて赤になっていません。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Deck の `fileVersion` 1・`harmony-lab-v1.json`（`fileVersion` 3 へ引き継ぐ）の扱いは、`release-inclusion-audit.md` の「保存の形の確かめ」のとおりです。
- 流したテスト（**PASS**）: `npx vitest run src`（FULL の Vitest 8066 / 8068）。`cargo test --manifest-path src-tauri/Cargo.toml --locked` → **82 passed**。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（`prepare.mjs` の 7 つの確かめの中） |
| `npm run security:audit` | **PASS**（high 以上は 0。low 1 件は開発用の依存の奥） |
| `cargo audit --file src-tauri/Cargo.lock`（cargo-audit 0.22.2） | **EXIT=0**・脆弱性 0 |

- 依存の版は、この回で上げていません。

## 依頼の外で変えた物

- FULL のビルドでは、`ESBUILD_BINARY_PATH` でローカル master の木の `esbuild.exe` を使いました（V433 と同じ環境の問題。SHA-256 は一致を確かめました）。検査の中身は変えていません。
- 直さずに残した物: 和声ラボの「前回のつづき」カードの乗せた時は、今も枠がティールになるだけです（指示書はユニットのカードと同じ見た目）。12 キーの札の乗せた時・Tab の枠の色を練習の色にする規則も、CSS にありません。リリースを止める物ではないので、次の回へ回します。
