# v4.5.0 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.5.0`（ローカル `master` `0f63abc5` から）。比較元は `origin/master` `cf4dcdac`（HarmoDeck v4.4.0）で、前の版のコードは `803a1f76`。この回も **全部の spec**（263 本）を流しました。

## FULL（AGENTS.md の 7）

`npm run test:full:all` を `126809fd` で流しました。ビルドの同一性は PASS（dist は `126809fd` の fixture のビルド）。その後に足したのは版の番号と文書だけです。

- 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（57/57）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript は、すべて PASS。
- **Vitest full: PASS 8089 / 8091**（残りは元からの todo と skip）。
- **Playwright full (all light)**（core 166 本＋extended light 84 本。skip 10 は元から）: 1882 passed / 7 failed / 10 skipped。
  - `m251-01-master`・`p12-1-dojo-ui`・`p12-2-master`・`p12-3-dojo`・`p12-4-back`・`p12-4-progressions` の 6 本は、FULL の途中で続けて起きたタイムアウトと片付けの遅れでした。単独で 2 回流して 2 回とも緑（揺れ）。
  - `v433-b3-first-chord`（線と音の差が ±20 ms の境目）は、単独でも 2 回とも赤（24.26 ms・20.51 ms）。持ち越しです。v4.4.0 でも 2 回とも赤でした（21.34 ms・20.43 ms。V450-REL の測り）。
- **Playwright heavy pass**（10 本・`--workers=2`）: 別に流して **PASS 97 / 97**。
- **Playwright real-time audio**（3 本・`--workers=1`）: 別に流して **PASS 16 / 16**。
  - FULL は light が赤だとそこで終わるので、この 2 段は同じ HEAD・同じ fixture のビルドで、FULL と同じ spec の一覧・ワーカー数で別に流しました。
- V450 と追加改修で足した spec（`e2e/v450-*`・`e2e/warmup-layout.spec.ts`）は、赤になっていません。

## 再生の音の比べ（AGENTS.md の Audio changes）

`ba572305`（再生を止める時のフェードを 2 ブロック先に予約）で再生の止め方が変わったので、`v431c-chord-changes` の通しの演奏 12 条件（編集・Voicing Loop・共通音を保つ Voicing Loop・ホーム・Deck のメニュー・MIDI 鍵盤、それぞれエレピとピアノ）を、v4.4.0（`803a1f76`）と今で 2 回ずつ測りました。値は最初のコードの頭から最後のコードの頭までの RMS（dBFS）です。

| 場面 | 音 | v4.4.0 1 回目 | v4.4.0 2 回目 | 今 1 回目 | 今 2 回目 |
|---|---|---:|---:|---:|---:|
| 編集 | エレピ | −14.147 | −14.147 | −14.147 | −14.147 |
| 編集 | ピアノ | −20.620 | −20.620 | −20.620 | −20.620 |
| Voicing Loop | エレピ | −15.019 | −15.019 | −15.019 | −15.019 |
| Voicing Loop | ピアノ | −20.504 | −20.504 | −20.504 | −20.504 |
| Voicing Loop（共通音を保つ） | エレピ | −17.411 | −17.411 | −17.411 | −17.411 |
| Voicing Loop（共通音を保つ） | ピアノ | −22.819 | −22.819 | −22.819 | −22.819 |
| ホーム | エレピ | −14.147 | −14.147 | −14.147 | −14.147 |
| ホーム | ピアノ | −20.630 | −20.630 | −20.630 | −20.630 |
| Deck のメニュー | エレピ | −14.147 | −14.147 | −14.147 | −14.147 |
| Deck のメニュー | ピアノ | −20.630 | −20.630 | −20.630 | −20.630 |
| MIDI 鍵盤 | エレピ | −14.228 | −14.480 | −14.785 | −14.566 |
| MIDI 鍵盤 | ピアノ | −19.505 | −19.505 | −19.451 | −19.499 |

- MIDI 鍵盤のエレピ以外の 11 条件は、v4.4.0 と今で同じ値です（差 0.000 dB）。
- MIDI 鍵盤のエレピは、1 回目の組で −0.557 dB の差が出ました。この場面は、キーを押す時刻をページの時計で出すため、同じ版でも測るたびに値が動きます。v4.4.0 と今を交互に 5 回ずつ足して測ると、v4.4.0 は 7 回で −14.794〜−14.228 dB（幅 0.566 dB、平均 −14.560）、今は −14.883〜−14.387 dB（幅 0.496 dB、平均 −14.617）で、平均の差は −0.057 dB でした。MIDI 鍵盤の音を鳴らすコード（`src/audio/midiInputPianoMonitor.ts` と、そこから使う楽器の作り方）は v4.4.0 から変わっておらず、`ba572305` が変えた止める時のフェードはこの場面では通りません。v4.5.0 で生まれた差ではありません。
- クリック・音の谷・共通音の検査は、MIDI 鍵盤のエレピのクリックの検出が、今で 7 回中 2 回、v4.4.0 で 7 回中 2 回赤になりました（どちらも同じ揺れ）。ほかの条件は緑です。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Deck の `fileVersion` 1・`harmony-lab-v1.json`（`fileVersion` 3 のまま）の扱いは、`release-inclusion-audit.md` の「保存の形の確かめ」のとおりです。
- 流したテスト（**PASS**）: FULL の Vitest 8089 / 8091。

## セキュリティと依存の監査（B5）

- `npm run security:scan` と `npm run security:audit` は、`prepare.mjs` の確かめの中で流します。
- 依存の版は、この回で上げていません。

## 依頼の外で変えた物

- FULL と比べのビルドでは、`ESBUILD_BINARY_PATH` でローカル master の木の `esbuild.exe` を使いました（V440 と同じ環境の問題。SHA-256 は一致を確かめました）。検査の中身は変えていません。
