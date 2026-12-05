# v4.2.0 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.2.0`（ローカル `master` `89d55f6a` から）。比較元は `origin/master` `746cbb55`（v4.1.0）。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Vault の `fileVersion` 1・`harmony-lab-v1.json`・すべての `loop-vault:*` キーは v4.1.0 から変えていません。
- 新しく増えた物: `custom-drill-v1.json`（Custom Drill のパック）、`loop-vault:custom-drill-sort:v1`（一覧の並び順）。`git diff 746cbb55 HEAD -- src` で `loop-vault:` から始まる新しいキーはこの 1 つだけ（ほかに `loop-vault://live-midi-command`・`loop-vault://live-midi-snapshot` があるが、これは Tauri のイベント名で localStorage のキーではない）。
- `harmony-lab-v1.json` は v4.1.0 の形（`app`・`fileVersion: 1`・`units`・`circleOfFifthsKeys`）のまま読める。`src/domain/harmonyLab/records.ts` は v1 を読むと `fileVersion: 2` に移し、v4.1.0 の「見本で弾いた・見本なしで弾いたキー」を残したまま新しい段階の項目を足す（残したキーは新しい合格には数えない）。v4.1.0 のファイルを読む道は残っている。
- 流したテスト（**すべて PASS**）:
  - `npx vitest run src/storage src/store src/domain/harmonyLab/__tests__ src/domain/customDrill/records.test.ts` → **31 files / 260 passed・1 todo**
  - この中の `harmonyLab/__tests__/v410-01-contracts.test.ts`・`progress.test.ts`・`records.test.ts` が v4.1.0 のファイル形式の互換を見ている。
  - ストレージの互換（`src/storage/*`）と `src/store/*` も同じ実行に含む。
- v4.1.0 の `harmony-lab-v1.json` を読めない形は見つかっていない。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（Tracked security scan PASS・出力は伏せ字） |
| `npm run security:audit` | **PASS**（`npm audit --audit-level=high`。`minimatch` の **low 1 件**は開発用の依存の奥で、high 以上は 0） |
| `cargo audit`（`src-tauri`、cargo-audit 0.22.2） | **EXIT=0**・12 件の allowed warning（`glib` の unsound・`pin-project-lite` の yanked など、これまでどおり許容している物） |

同じメジャーの中で直らない重大な脆弱性はありません。

## 最後の全部のゲート（B8）

`release/v4.2.0` の HEAD で、型検査（アプリ・E2E）・`npm run lint`・`npm run validate:docs-layout -- --release`・`npm run security:scan`・`cargo test --manifest-path src-tauri/Cargo.toml --locked`・`npm run test:full:all` を実行し、すべて PASS を確かめます。

- `validate:docs-layout -- --release` はここが 2 回目（1 回目は B6、3 回目は B10 の公開コミットの直後、4 回目は P-2 の push の直前）。**流せない時はそこで止まり**、通常モードやほかの検査・手で grep した物で代わりにしません。
- `test:full:all` で今回触れていない spec が 1 本だけ落ちた時は、その spec を単独で 3 回続けて通してから流し直す。同じ所で 2 回続けて落ちたら止まる。
- 通ったテストの数（百の位で切り捨て）が `README.md`・`README.en.md` と違えば、文書だけ直して B7 のコミットに足し（新しいコミット）、B8 をやり直す。
- 通った HEAD の SHA と `HEAD^{tree}` を記録する。**B8 を通した後にツリーは変えず**、そのツリーから配布物を作る。

### 結果（2026-12-05）

- **FULL は `b92787bf` で 1 回 PASS（3 回目）**。`test-dx` の結果ファイル `2026-12-05T08-32-35-639Z-full-all-metrics.json` の `head` が `b92787bf6e59ee30c75dbf1e2c11e7afed616216` であることを確かめた。
  - Vitest **7526/7527（1 todo）**、Playwright light **1575/1585（10 skips）**、heavy **97/97**、real-time audio **16/16**。
  - この回の `git diff --check` だけが `release-validation.md` の末尾の空行 1 行を指して FAIL した（テストは全部 PASS）。
- `b92787bf` → `7cb8b5d8` の差は `release-validation.md` の空行 1 行の削除だけ（1 file, 1 deletion）。コードもテストも変わっていない。
- その後の `941e4be1` は、v4.1.0 から入っていた**空白だけの 6 行**（行末の空白 4 か所・末尾の空行 2 か所）を落とした物で、挙動の変更はない。`git diff --check 746cbb55 HEAD` を緑にするため。
- `941e4be1` で流した 7 つ（**すべて PASS**）: `git diff --check 746cbb55 HEAD` 0、`npx tsc --noEmit` 0、`npx tsc -p tsconfig.e2e.json --noEmit` 0、`npm run lint` 0、`npm run validate:docs-layout -- --release` PASS（追跡 4352 ファイル・公開語 14 語）、`npm run security:scan` PASS、`cargo test --locked` **54 passed**。
- 既知の課題: `p16-ear-keyboard` の 768×640 が、heavy の流し方で白鍵の縦横比 3.12 になることがある（同じコードの 3 回目の FULL では通っている）。**次の版で直す**。
- `test:full:all` はこの後もう流さない（continue6 の決定）。

## V420-FIX1 の後の確かめ（2026-12-05）

- FULL（`test:full:all`）は **`b92787bf` で 1 回 PASS**（前の節の 3 回目）。V420-FIX1 の後は流していない。
- P-1 の作者の確認で出た 5 つを `fix/v420-p1` で直し、`master` へ `--no-ff` で入れた（**`00104b8f`**）。
  1. 進行の題名: マウスで押した文字の位置にキャレットが来る。キーボードでは今までどおり全部選択。大きさ・位置は変えない。
  2. タイミング合わせ: 測れたらその場で保存し、「タイミング合わせができました」と✓を出す。戻りは「練習へ戻る」／「一覧へ戻る」。
  3. タイミング合わせは任意。未設定でも「▶ 始める」で練習が始まり、判定の遅れは 0。ピルの言葉は「未設定」。
  4. 2・1・1 拍の小節: 縦線が光るカードの箱の中を通る（カードは等幅のまま）。休符のカードにも位置を付けた。
  5. Custom Drill の練習画面の上の段: 「MIDI 設定」を消し、「‹ Custom Drill」を 1 行にした。
- ゲート（**FULL は流さない**）:
  - `npx tsc --noEmit`・`npx tsc -p tsconfig.e2e.json --noEmit`・`npm run lint`・`git diff --check 746cbb55 HEAD` は **PASS**。
  - 単体 `src/views/custom-drill`・`src/components/capture`・`src/views/ProgressionWorkspacePage` = **15 files / 120 passed**。
  - 指定の E2E 10 本: **101 passed**（`v420-fix1` 4/4・`v420-cd` 9/9・`v420-cd345` 15/15・`v420-rel-steady`・`v420-rel-transport` 3/3・`p23-15-progression-header`・`p23-15b-header-narrow`・`phase8.8.4-text-transport`・`p24-05-text-unified`・`capture-flow`）。`v420-cd345` は 10 本同時で 1 回だけ probe の待ちが 20 秒を超えたが、単独 3 回とも 15/15 緑（負荷の flake）。
  - `npm run test:fast`: 型検査・lint・Vitest **7526/7527** は PASS。Playwright は `dojo-display-judge` のクリックが 1 回タイムアウトしたが、その spec を単独で 2 回とも **9/9** 緑なので flake と切り分けた。
- `README` のテスト数は変えない（件数の桁は同じ）。

## V420-FIX2 の後の確かめ（2026-12-06）

- FULL（`test:full:all`）は **`b92787bf` で 1 回 PASS**。V420-FIX2 の後も流していない。
- 作者の確認で出た 2 つを `fix/v420-p2` で直し、`master` へ `--no-ff` で入れた（**`20f40b2a`**）。
  1. 押せない段階のカーソル: `chord-dojo.css` の `.dojo button:disabled` を `wait` から `default` へ。`stageSteps.css` は `.lv-stage-steps button.lv-stage-step:disabled` にして、どの画面でも勝つようにした。鳴らしている間の待ちはそのまま。
  2. 入力欄の候補: `src` の `.tsx`（テストを除く）の、`type` 無し＋`text`・`number`・`search`・`email`・`url`・`tel` の `<input>` **26 個（18 ファイル）**に `autoComplete="off"`。`src/noAutofill.test.ts` が付け忘れを落とす。
- ゲート（**FULL は流さない**）:
  - `npx tsc --noEmit`・`npx tsc -p tsconfig.e2e.json --noEmit`・`npm run lint`・`git diff --check 746cbb55 HEAD` は **PASS**。
  - `npx vitest run src/noAutofill.test.ts` = **1/1 PASS**。
  - E2E 7 本（`v420-fix1`・`v420-cd`・`v420-rel-hl`・`accessibility`・`visual`・`capture-flow`・`vault-flow`）= **34/34 PASS**。
  - `npm run test:fast`: 型検査・lint・Vitest **7527/7528** は PASS。Playwright は `p23-23a-ear-stage` と `p25-16-finish`（28 と 28.000061 の浮動小数）が 1 回ずつ落ちたが、どちらも単独で 2 回とも **6/6・16/16** 緑なので flake と切り分けた。
- `README` のテスト数は変えない（件数の桁は同じ）。
