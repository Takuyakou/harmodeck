# README 用の画像と動画

## v5.1.0 用画像（2026-12-19 撮影）

日英 README の `v51-*.png` 9枚は、開発版 `0ce4a337` を Chromium で撮影したものです。1440×900、ja-JP、Asia/Tokyo。アプリのテスト用の接続と合成データを使用し、個人の MIDI、録音、Deck は使っていません。

- 「取り込む」、Deck、Voicing Loop は同じ4小節（Dm7、G7、Cmaj7、A7）を表示しています。ホームと Deck には撮影用の進行を5件登録しました。
- Song Practice は合成 MIDI「夜の小径」の9〜10小節です。通常表示は Moss、楽譜は Paper を使いました。
- Chord Dojo、Bass Practice、Custom Drill は練習を選ぶ画面です。
- 30秒デモは v5.0.0 で収録したものを引き続き使用しています。

## v5.0.0 用デモ「春の帰り道」（2026-12-17 収録）

日英の README では、30秒の無音プレビュー（`v5-demo.gif`）から音付きの [MP4](v5-demo.mp4) を開けます。動画は 1440×984、30 fps、H.264 / AAC です。

v5.0.0 公開前のフロントエンドを下記の画像と同じ撮影用設定で Chromium 上で操作し、アプリの再生音だけを収録しました。ホームから Voicing Loop に進む場面と、Song Practice でお手本を聴きながら楽譜を開く場面をつないでいます。撮影用に作った4小節（Cmaj7、D、Bm7、Em7）と、その進行にメロディを付けた合成 MIDI を使っています。実機の打鍵や演奏判定は含みません。

## v5.0.0 用画像（2026-12-17 撮影）

v5.0.0 公開時の日英 README とリリースノートには、v5.0.0 のフロントエンドを新しい Chromium コンテキストで撮影した `v5-*.png` 9枚を使用しています。1440×900、ja-JP、Asia/Tokyo。撮影用ビルドは合成データを有効にし、圧縮を無効にしています。実際の機器、録音、個人の MIDI や Deck は使用していません。

- ホームと Deck は撮影用に作った5件の進行です。「取り込む」と Voicing Loop は README の4小節を使っています。
- Song Practice はテスト用の合成 MIDI「夜の小径」の9〜10小節を表示しています。通常表示は Moss、譜面表示は Paper です。
- Chord Dojo、Bass Practice、Custom Drill は各練習を選ぶ画面です。

## v4.3.0 用画像（2026-12-06 撮影）

`README.md` および `README.en.md` のうち、この版で見た目が変わった 2 枚だけを、2026-12-06 に、`release/v4.3.0`（`220a95c9` のツリー）の production frontend ビルド（`dist/`）を Playwright で起動して撮り直しました。

- `v3-bass-practice.png`: Bass Practice ホーム。楽器の欄（弦・利き手・フレット）がアプリ共通の切り替えになった所。
- `v4-custom-drill.png`: Custom Drill の練習画面。段階の行が共通の切り替えになり、済んだ段に ✓ が付く所。見本「4拍目裏の先取り」を ③ ゆっくり弾く から走らせ、合成の MIDI 入力（`VITE_P527_E2E_FIXTURE=1` と `?p12`）で撮っています。ヘッダーには「合成入力」と出ます。
- どちらも専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`・`Asia/Tokyo`）とメモリ内 Vault を使い、実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。知らせ（トースト）は閉じてから撮りました。
- ほかの画像（ホーム・Voicing Loop・Vault・進行エディタ・Chord Dojo）は、この版で見た目が変わっていないので v4.2.0 のままです。
## v4.2.0 用画像（2026-12-05 撮影）

`README.md` および `README.en.md` 用の静止画を、2026-12-05 に、local `release/v4.2.0`（`5a859c96` のツリー。B7 の文書だけを足した状態）の production frontend ビルド（`dist/`）を Playwright で起動して撮り直しました。左のメニューに **Custom Drill（DR）** が加わり、取り込む画面は「キャンセル」・曲/共通の BPM・たたんだ「詳しい設定」・つながったロールのある v4.2.0 の画面です。

専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`・`Asia/Tokyo`）とメモリ内 Vault を使い、通常の操作（ホームの「サンプル進行を 3 件入れて試す」・合成の 8 小節 MIDI `night-loop.mid`（和音＋ベース）をドロップして「解析する」→ おすすめの範囲を開いて「1〜4小節」を選び、名前「夜のループ」で Vault へ保存 → その進行を Voicing Loop で開いて再生 → ホーム → Chord Dojo → Bass Practice）だけで表示しています。実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。知らせ（トースト）と Chord Dojo の MIDI の帯は閉じてから撮りました。

**Custom Drill の 1 枚だけ**は、段階を走らせた所を撮るため、合成の MIDI 入力を有効にした撮影用のビルド（`VITE_P527_E2E_FIXTURE=1`）と `?p12` を使っています。パックは見本「4拍目裏の先取り」を ③ まで進めた合成の記録、入力は合成（ヘッダーには「合成入力」と出ます）で、実 Vault・実 MIDI は使っていません。画面と操作は production と同じ物です。

| 画像 | 内容 |
| --- | --- |
| [v3-home.png](v3-home.png) | ホーム画面（今日のループ、続きから、最近入れた進行、取り込む・練習・自分の引き出し） |
| [v3-voicing-loop.png](v3-voicing-loop.png) | Voicing Loop の練習画面（夜のループ C–Am–F–G の 4 小節。現在/次/その次、左右の運指、進行タイムライン、88 鍵盤） |
| [v3-vault.png](v3-vault.png) | Vault 画面（合成の進行 3 件と MIDI の「夜のループ」・右の欄のプレビューと、残る音がつながったロール・DAW 書き出し・練習への受け渡し） |
| [v3-correction-workspace.png](v3-correction-workspace.png) | 進行エディタ（合成 MIDI 8 小節の解析後。おすすめの範囲を開き、詳しい設定は閉じたまま、Vault への保存） |
| [v3-chord-dojo.png](v3-chord-dojo.png) | Chord Dojo ホーム（定番の進行・2-5-1 Master・耳で弾く・ボイシングドリル・ガイド練習・和声ラボ） |
| [v4-custom-drill.png](v4-custom-drill.png) | Custom Drill の練習画面（見本「4拍目裏の先取り」の ③ ゆっくり弾く を走らせ、今 Cmaj7 と次 Am7、段階 1・2 に済みの印） |
| [v3-bass-practice.png](v3-bass-practice.png) | Bass Practice ホーム（度数・リズム・ルートの動き・コード進行のベース・MIDI のベースライン・楽器の設定） |

`v3-demo.gif` は、同じツリーで `npm run build` の後に `node scripts/demo/record-demo.mjs` を回して録り直しました（960px・15fps・音なし・26 秒・7.05MB）。`v4-harmony-lab.png` は README から使わなくなりましたが、v4.1.0 の物をファイルとして残しています（README では未使用）。

## v4.1.0 用画像（2026-12-02 撮影）

`README.md` および `README.en.md` 用の静止画 7 枚を、2026-12-02 に、local `master`（`38836356`）に V410-02 の S1（1-B ロゴ・チェック揺れ修正）を加えた production frontend ビルド（`dist/`）を Playwright で起動して撮り直しました。左上のアプリ名は **HarmoDeck**、タイトルバーと起動画面のロゴは新しい **1-B（ファン・デッキ）** です。

専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`・`Asia/Tokyo`）とメモリ内 Vault を使い、通常の操作（ホームの「サンプル進行を 3 件入れて試す」・合成の 8 小節 MIDI `night-loop.mid` をドロップして「パートを確かめる」→「解析する」→ 保存範囲「1〜8小節」と最初のカードを選ぶ → 名前「夜のループ」で Vault へ保存 → その進行を Voicing Loop で開く → ホーム → Chord Dojo → 和声ラボ Unit 1）だけで表示しています。実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。知らせ（トースト）と Chord Dojo の MIDI の帯は閉じてから撮りました。和声ラボのステージ内にある MIDI 未接続の案内は、撮影時だけ非表示にしています（アプリの状態は変えていません）。

| 画像 | 内容 |
| --- | --- |
| [v3-home.png](v3-home.png) | ホーム画面（今日のループ、続きから、最近入れた進行、取り込む・練習・自分の引き出し） |
| [v3-voicing-loop.png](v3-voicing-loop.png) | Voicing Loop の練習画面（夜のループ C–Am–F–G7 の 8 小節。現在/次/その次、左右の運指、進行タイムライン、88 鍵盤） |
| [v3-vault.png](v3-vault.png) | Vault 画面（合成の進行 3 件と MIDI の「夜のループ」・右の欄のプレビュー・DAW 書き出し・練習への受け渡し） |
| [v3-correction-workspace.png](v3-correction-workspace.png) | 進行エディタ（合成 MIDI 8 小節の解析後。コードカード、ピアノロール、おすすめの範囲、Vault への保存） |
| [v3-chord-dojo.png](v3-chord-dojo.png) | Chord Dojo ホーム（定番の進行・2-5-1 Master・耳で弾く・ポインティングドリル・ガイド練習・和声ラボ） |
| [v4-harmony-lab.png](v4-harmony-lab.png) | 和声ラボ Unit 1「主要三和音と4声の基本配置」の学習画面（大譜表・音名・指番号・鍵盤・A/B 聴き比べ・キー/ユニット表示） |
| [v3-bass-practice.png](v3-bass-practice.png) | Bass Practice ホーム（度数・リズム・ルートの動き・コード進行のベース・MIDI のベースライン） |

`v3-demo.gif` は v4.0.0 のものをそのまま使っています。

## v4.0.0 用画像（2026-12-02 撮影）

`README.md` および `README.en.md` 用の静止画 6 枚とデモ GIF を、2026-12-02 に、local `release/v4.0.0`（`ec7fb8ba` のツリー、`master` `dffff0a8`）の production frontend ビルド（`dist/`）を Playwright で起動して撮り直しました。左上のアプリ名は **HarmoDeck**、ヘッダーの MIDI ミュートボタン・2-5-1 Master の「まわす／つかむ／ためす」・Vault 右の欄のゴミ箱など、v4.0.0 の画面です。

専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`・`Asia/Tokyo`）とメモリ内 Vault を使い、通常の操作（テキスト入力で合成の進行 4 件「練習用の進行 A〜D」を保存・フォルダ「制作中」を作って 4 件を移す・Vault の行を選んで右の欄のプレビューを開く・そこから「Voicing Loop で弾く」・合成の 8 小節 MIDI（和音＋ベース）を取り込んで解析し「1〜4 小節」の保存範囲を選ぶ）だけで表示しています。実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。知らせ（トースト）と Chord Dojo の MIDI の帯は閉じてから撮りました。

| 画像 | 内容 |
| --- | --- |
| [v3-home.png](v3-home.png) | ホーム画面（今日のループ、続きから、最近入れた進行、取り込む・練習・自分の引き出し） |
| [v3-voicing-loop.png](v3-voicing-loop.png) | Voicing Loop の練習画面（Cmaj7–Am7–Fmaj7–G7 の同じ並び。現在/次/その次、左右の運指、進行タイムライン、88 鍵盤） |
| [v3-vault.png](v3-vault.png) | Vault 画面（フォルダ「制作中」と合成の進行 4 件・右の欄のプレビューとゴミ箱・DAW 書き出し） |
| [v3-correction-workspace.png](v3-correction-workspace.png) | 進行エディタ（合成 MIDI 8 小節の解析後。コードカード、ピアノロール、おすすめの範囲（1〜4 小節）、Vault への保存） |
| [v3-chord-dojo.png](v3-chord-dojo.png) | Chord Dojo ホーム（定番の進行、2-5-1 Master、耳で弾く、ボイシングドリル、ガイド練習、和声ラボ） |
| [v3-bass-practice.png](v3-bass-practice.png) | Bass Practice ホーム（度数・リズム・ルートの動き・コード進行のベース、MIDI のベースライン、楽器・指板設定） |
| [v3-demo.gif](v3-demo.gif) | デモ（テキストからカードを作って「ルートレス」に変えて保存 → Vault から Voicing Loop で再生 → Chord Dojo の 1 問。960px・15fps・音なし・7.61MB） |

デモ GIF は `npm run build` の後に `node scripts/demo/record-demo.mjs` で録り直しました（v4.0.0 で保存後の導線が Vault 経由になったため、この手順に合わせてスクリプトも更新しています）。撮影に使った Playwright のスクリプトはリポジトリに入れていません（`p89-generated/` は git の対象外です）。

---

## v3.3.0 用画像（2026-11-30 撮影）

`README.md` および `README.en.md` 用の 3 枚を、2026-11-30 に、local `release/v3.3.0`（`9fdc1599` のツリー）の production frontend ビルド（`dist/`）を Playwright で起動して撮り直しました。
専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`）とメモリ内 Vault を使い、通常の操作（テキスト入力で合成の進行を 4 件保存・フォルダ「制作中」を作る・Vault の行を選んでプレビューを開く・Voicing Loop で弾く・Chord Dojo を開く）だけで表示しています。実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。知らせ（トースト）は閉じ、Chord Dojo は MIDI の知らせの帯を閉じてから撮りました。

| 画像 | 内容 |
| --- | --- |
| [v3-chord-dojo.png](v3-chord-dojo.png) | Chord Dojo ホーム（4 つの練習・右の列・下の「順番に学ぶ」とガイド練習・和声ラボ） |
| [v3-vault.png](v3-vault.png) | Vault 画面（フォルダ「制作中」と合成の進行 4 件・右の欄のプレビュー） |
| [v3-voicing-loop.png](v3-voicing-loop.png) | Voicing Loop の練習画面（Cmaj7–Am7–Fmaj7–G7 の同じ並び） |

---

## v3.0.0 用画像（2026-11-22 撮影）

`README.md` および `README.en.md` 用の画像は 2026-11-22 に、local `master`（`0b7180c5`）の production frontend ビルド（`dist/`）を Playwright で起動して撮影しました。
専用の新しいブラウザコンテキスト（`1440×900`・ダークテーマ・`ja-JP`）とメモリ内 Vault を使い、通常の操作（合成 MIDI のドラッグ＆ドロップ解析・テキスト入力・Vault 保存・画面遷移）だけで表示しています。実 Vault・個人 MIDI・録音・機器 ID・個人パスは一切使用していません。
`v3-chord-dojo.png` と `v3-bass-practice.png` は、P23-67（見出しの整理）のあと local `master`（`6a857dfb`）で、同じ撮り方で撮り直しました。

| 画像 | 内容 |
| --- | --- |
| [v3-voicing-loop.png](v3-voicing-loop.png) | 合成 MIDI から保存した 4 小節進行（Cmaj7–Am7–Fmaj7–G7）の Voicing Loop 画面（現在/次/その次のコード、左右運指、次への動き、88 鍵盤） |
| [v3-home.png](v3-home.png) | ホーム画面（今日のループ、ミニピアノロール、続きから、最近入れた進行、取り込む・練習・自分の引き出し） |
| [v3-correction-workspace.png](v3-correction-workspace.png) | 合成 MIDI（8 小節、和音＋ベース 2 パート）解析後の修正作業場と 1〜4 小節の保存範囲選択 |
| [v3-vault.png](v3-vault.png) | 合成データ 4 件を保存した Vault 画面（キー帯、検索・絞り込み、右プレビュー、DAW ドラッグ） |
| [v3-chord-dojo.png](v3-chord-dojo.png) | Chord Dojo ホーム（定番の進行、2-5-1 Master、耳で弾く、ボイシングドリル、ガイド練習 Lv1〜総合、今日のおまかせ） |
| [v3-bass-practice.png](v3-bass-practice.png) | Bass Practice ホーム（聴いてまねる 4 種、MIDI のベースライン、楽器・指板設定） |

---

## v2.0.0 用画像（過去のリリース参照用に保持）

日本語READMEのv2.0.0画像は2026-10-03に、検証済みproduction frontend（build code `d70623ae`）からPlaywrightで撮影しました。
専用の新しいブラウザコンテキストとメモリ内Vaultを使い、通常の取り込み→解析→保存→練習操作で表示しています。galleryやfixture専用routeは使っていません。

| 画像 | 内容 |
| --- | --- |
| [v2-correction-workspace.png](v2-correction-workspace.png) | MIDI解析後の修正作業場と保存範囲 |
| [v2-vault.png](v2-vault.png) | 合成MIDIから保存した進行と検索・絞り込み |
| [v2-voicing-loop.png](v2-voicing-loop.png) | 元MIDIを選択した練習画面、左右の運指・次への動き・鍵盤 |

撮影サイズは1600×1000です。これはREADME用の撮影条件であり、製品の必須解像度ではありません。

自作した8小節のC–Am–F–Gを、和音とベースの2パートで入力しました。表示名・タイトルも撮影用です。
実Vault・個人MIDI・録音・機器ID・個人パスは使用していません。画像の加工やUIの差し替えはしていません。
解析準備の完了と保存状態を待ち、通常の閉じる操作で通知を閉じてから撮影しました。

既存の `hero.png` 等は過去の画像です。過去のリリースノート等からの参照を壊さないため残しています。
