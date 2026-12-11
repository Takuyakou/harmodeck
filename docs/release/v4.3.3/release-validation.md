# v4.3.3 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.3.3`（ローカル `master` `b93b2ae1` から）。比較元は `origin/master` `4055b3f5`（HarmoDeck v4.3.2）。この回は **全部の spec** を流しました（V433-RUN と FIX1〜FIX7 は、変えた画面の spec だけを流していたため）。

## FULL（AGENTS.md の 7）

`npm run test:full:all` を 2 回流しました。ビルドの同一性は、2 回とも PASS（dist は、1 回目は `b93b2ae1`、2 回目は `31076091` の fixture のビルド）。

- 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（57/57）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript は、2 回ともすべて PASS。
- **Vitest full: 1 回目 PASS 7965 / 7967、2 回目 PASS 7966 / 7968**（残りは元からの todo と skip）。
- **Playwright full (all light)**（全 spec。skip 10 は元から）:

| 回 | HEAD | 結果 | 赤 |
|---|---|---|---|
| 1 | `b93b2ae1` | 1808 passed / 18 failed / 10 skipped | 下の 15 件＋揺れ 3 件（`p22-01-back`・`p22-01-practice`・`v433-fix3-first-play`。単独で緑） |
| 2 | `31076091` | 1819 passed / 7 failed / 10 skipped | `p18-01-stage2`・`p22-01-practice`・`v431c-chord-changes`（MIDI 鍵盤のエレピ）・`v431q-replay-clicks`（home-stop-play）・`v431s-voicing-card-clicks`（C）・`v433-b3-first-chord`（エディタ）・`v433-fix3-first-play` |

- 1 回目の赤の 15 件は、同じ spec を単独で 2 回流しても 2 回とも赤でした。v4.3.2 では緑だった物で、1 件ずつ見分けて直しました（`31076091` まで 10 commit）。
  - アプリの不具合 4 つ: Deck で並べ替えできない並び順の Alt+↑↓ が何もしない（U26 が足した条件）／保存ボタン横の `Ctrl+Enter` の印の色が薄い（axe の 3.34:1。opacity を外して約 5:1）／上の帯で小さい文がボタンの外にあり名前が 17px ずれる（U23）／「お手本を再生中」の箱が高く、今と鍵盤が 15px 下がる（U22）。
  - 作者決定の変更にテストが追いついていなかった物 8 件（耳の練習の 1 和音 1 小節・Deck のフォルダの見出しが選べる・MIDI の「解析して保存」のボタンの間隔・上の帯のモード名がボタン・U21 の帯の光を廃止して譜面の線・U25 の反応）は、文書の値に合わせて書き直しました（コメントに `V433-REL` と理由）。
  - 基準の画像は `visual.spec.ts` の 2 枚（Home・progression-detail-default）だけ作り直しました（差は音量つまみ 2 つ・Deck の書き出しのボタンで Deck の行が 44px 下がる事・サイドバーの項目）。差の絵は `p89-generated/v433-rel/visual-diff/` にあります（git の外）。
- 2 回目の赤 7 件は、軽い段の spec だけを単独で 2 回流しました（`v433-fix3-first-play`・`v433-b3-first-chord` は、もう 2 回）。
  - `p18-01-stage2`・`p22-01-practice`・`v431c-chord-changes`・`v431q-replay-clicks`・`v431s-voicing-card-clicks`: 2 回とも緑。揺れとして通しました。
  - `v433-fix3-first-play`: 2 回目の単独の 1 回目で 1 回赤（「there are samples before the booking」）、その後の単独 2 回は緑（合計 4 回緑・1 回赤）。揺れとして通しました。
  - `v433-b3-first-chord`: 1 回目の単独で、テキストの 1 件（「text 5: the recording has no break」）と、エディタの 1 件（線と音の ±20 ms）が赤。次の単独では緑。V433-REL の持ち越し（±20 ms の境目）として記録しました。
- **Playwright heavy pass**（`--workers=2`）: 2 回とも **PASS 97 / 97**。
- **Playwright real-time audio**（`--workers=1`）: 2 回とも **PASS 16 / 16**。
  - FULL は light が赤だとそこで終わるので、この 2 段は同じ HEAD・同じ fixture のビルドで、FULL と同じ spec の一覧・ワーカー数で別に流しました（ビルドの同一性は PASS）。
- 持ち越しは、`v433-b3-first-chord` の境目だけです（`p23-23a-ear-stage` の C5/C6 は、この回は緑でした）。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Deck の `fileVersion` 1・`harmony-lab-v1.json` は v4.3.2 から変えていません。
- 保存キーが 3 つ増えました（音量と消音の設定）。`loop-vault:midi-monitor-volume:v1`・`loop-vault:app-muted:v1`・`loop-vault:midi-monitor-muted:v2`。前の版の `loop-vault:master-volume:v1` と `loop-vault:midi-monitor-muted:v1` は、そのまま読んで引き継ぎ、古い方は消しません（`audioMutePreference.ts`・`audioMutePreference.test.ts`）。
- 流したテスト（**PASS**）: `npx vitest run src`（FULL の Vitest 7966 / 7968）。`cargo test --manifest-path src-tauri/Cargo.toml --locked` → **74 passed**。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（`prepare.mjs` の 7 つの確かめの中） |
| `npm run security:audit` | **PASS**（high 以上は 0。low 1 件は開発用の依存の奥） |
| `cargo audit --file src-tauri/Cargo.lock`（cargo-audit 0.22.2） | **EXIT=0**・脆弱性 0 |

- Deck の書き出しは、選んだフォルダの下に新しいフォルダを 1 つ作って、その中にだけ書きます。既にあるファイルは上書きしません。名前は Windows で使える形にして、2000 ファイル・64 MiB を超える時は書く前に断ります。

## 依頼の外で変えた物

- FULL のビルドでは、`ESBUILD_BINARY_PATH` でローカル master の木の `esbuild.exe` を使いました（V432 と同じ環境の問題。中身は同じ SHA-256）。検査の中身は変えていません。
