<div align="center">

<img src="public/loop-vault-icon.svg" width="88" height="88" alt="HarmoDeck">

<h1>HarmoDeck</h1>

日本語 | [English](README.en.md)

[![Latest release](https://img.shields.io/github/v/release/Takuyakou/harmodeck)](https://github.com/Takuyakou/harmodeck/releases/latest)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)

**「いいな」で終わるコード進行を、自分の引き出しに変える Windows アプリ。**

好きな曲のコード進行を拾って、響きが変わるところを聴き比べる。気に入った形を残して、今度は自分の曲で使ってみる。HarmoDeck は、そのための作曲・練習ツールです。

[Windows 版をダウンロード](https://github.com/Takuyakou/harmodeck/releases/latest)　·　[v5.1.0 の変更点](docs/release/v5.1.0/release-notes.md)　·　[はじめかた](#start)

</div>

[![ホームで4小節を聴き、Voicing Loop で両手の動きを確認。同じ進行を使った曲を Song Practice の縦ロールと楽譜で追います。](docs/images/v5-demo.gif)](docs/images/v5-demo.mp4)

[**音付きで見る（30秒・MP4）**](docs/images/v5-demo.mp4)　·　v5.0.0 で収録

<details>
<summary>ホームの静止画を見る</summary>

![ホームで「今日のループ」を再生中。レコードの下には前回の練習と最近の進行が並びます](docs/images/v51-home.png)

</details>
<a id="loop"></a>

## 好きな進行を、自分の曲で使うまで

たとえば、4小節目から最初に戻る瞬間が気に入ったとします。「取り込む」で「テキスト」を選び、この3行を貼り付けてみてください。

```text
Key: C major
BPM: 92
| Dm7 | G7 | Cmaj7 | A7 |
```

**最後の和音を1音だけ変えて、聴き比べる。** 4小節をループして、最後の `A7` を `Am7` に替えてみます。ド♯がドに変わるだけで、先頭の `Dm7` に戻るときの響きが変わります。

![コード譜を取り込んでできた Dm7、G7、Cmaj7、A7 の4枚のカード](docs/images/v51-capture.png)

**気に入った響きを、Deck に残す。** 「サビの終わり」「もう一度戻りたくなる進行」など、自分が思い出せる名前で保存します。曲作りで迷ったら、コード名や度数で探して試聴できます。MIDI から進行を拾い、耳で確かめながら区切りを直すこともできます。

![Deck に保存した5件の進行と、選んだ4小節のプレビュー](docs/images/v51-deck.png)

**同じコードで、別の響きを探す。** 保存した進行を **Voicing Loop** で開きます。コード名はそのままで、いちばん上の音や両手の間隔を変えてみてください。上の音だけを追うと、短いメロディが聴こえてきます。

![Voicing Loop で Dm7 から G7 への左右の指の動きと鍵盤を確認](docs/images/v51-loop.png)

**自分の曲に持ち込む。** Deck から DAW へ MIDI をドラッグして、作りかけのメロディに重ねます。リズムやベースを変えながら、自分の曲に合う形を探せます。

<a id="dojo"></a>

## Chord Dojo で、耳と指を鍛える

Deck に残した進行は **「自分の進行」** で区間を選んで練習できます。三和音から始めるなら **ガイド練習** へ。よく聴く曲の響きに近づきたいときは **定番の進行** へ。**2-5-1 Master** では同じ進行を12キーで、**和声ラボ** では和音の違いを聴き比べながら練習できます。「耳で弾く」と「ボイシングドリル」もここから開けます。

毎日のウォームアップは、5度圏・10トライアド・24調ループの3つ。その日の分を終えると、ジャケットに小さなレコードの印が付きます。短い時間で反復するなら「コード即応」と「譜読み」が使えます。

![Chord Dojo のジャケットから練習を選ぶ画面](docs/images/v51-chord-dojo.png)

<details>
<summary>Bass Practice と Custom Drill を見る</summary>

**Bass Practice** では、ベースの動きを聴いてまねたり、MIDI のベースラインに合わせて弾いたりできます。録音した演奏は音程とタイミングを振り返れます。

![Bass Practice の練習一覧と指板設定](docs/images/v51-bass-practice.png)

**Custom Drill** では、バッキング、単音ライン、コード進行のオリジナル課題を取り込めます。まずは見本の「4拍目裏の先取り」で、音を聴くところから始められます。

![Custom Drill の3つの見本](docs/images/v51-custom-drill.png)

</details>

<a id="song"></a>

## Song Practice で、まずは2小節

たとえば、サビの入りだけ手が止まるとき。MIDI ファイルを **Song Practice** にドロップし、左右のパートを確認したら、曲一覧から開いて練習する2小節を選びます。

![9〜10小節と次の小節の入り。五線譜の下に、左右の音と指番号が鍵盤に向かって並びます](docs/images/v51-song.png)

**「おまかせ」** では、お手本を聴いて、右手、左手、両手の順に練習します。左手だけをゆっくり繰り返したいときは **「手動」** で手と速度を指定できます。指番号は参考用です。「練習の設定」で表示を切り替えられ、どの指で弾いても判定は変わりません。

音の流れを覚えたら **「楽譜を開く」** を押してみてください。演奏中は譜面が自動で進み、止めると前後の段を確認できます。

![Paper 配色で楽譜を開いた画面。次の段を先読みしながら演奏できます](docs/images/v51-score.png)

<a id="start"></a>

## ダウンロードとはじめかた

[最新版のリリースページ](https://github.com/Takuyakou/harmodeck/releases/latest)の「Assets」から、使い方に合わせて選んでください。

| ファイル | 使い方 |
| --- | --- |
| `HarmoDeck_<version>_x64-setup.exe` | **インストールして使う。** 起動して案内に従ってインストール（日本語インストーラー対応） |
| `HarmoDeck_<version>_x64_ja-JP.msi` | Windows Installer 形式を使いたい場合 |
| `HarmoDeck.exe` | インストールせず単体で起動したい場合 |
| `SHA256SUMS` | ダウンロードしたファイルの SHA-256 照合用 |

MIDI 鍵盤を使う場合は画面上部の鍵盤アイコンから入力を選びます。鍵盤がない場合は Chord Dojo の自己判定で練習できます。旧称 Loop Vault のデータも引き継げます。

> [!NOTE]
> Deck・設定・練習記録・録音は、すべて手元の PC 内に保存します。MIDI ファイルや録音を外部サーバー・外部 AI へ送信する機能はありません。「設定」→「データ」から保存場所の確認、Deck の書き出し・読み込み、自動バックアップからの復元ができます。この README の画像はすべて合成データで撮影しており、個人の Deck・MIDI・録音は含まれていません。

---

## 動作環境と気をつけること

- **対応 OS**：Windows（x64）。[Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) が必要です（Windows 11 には標準で含まれています）
- **配布物の署名**：配布ファイルにはコード署名がまだありません。Windows の警告が表示された場合は、配布元がこのリポジトリの Releases であることと `SHA256SUMS` を確認してください
- **MIDI 解析**：完全な自動採譜ではありません。メロディ・装飾音・複雑な和声などは、進行エディタで音を聴きながら確認・調整する前提で設計しています
- **運指と拍子**：Song Practice の指番号は自動提案です。Voicing Loop では進行ごとに運指を編集・固定でき、一定の 1/4〜12/4 拍子に対応します。

<details>
<summary>技術構成と設計を開く</summary>

| 領域 | 使っている物 |
| --- | --- |
| デスクトップ | Tauri 2 / Rust（ファイルへの保存、DAW への MIDI のドラッグ＆ドロップ、MIDI 鍵盤の入力（midir）） |
| 画面 | React 18 / TypeScript / Vite 7 / Tailwind CSS |
| 状態とデータの約束 | Zustand / Zod（保存の境界での検証と、古い版のデータの読み込みテスト） |
| 音 | Tone.js（ピアノは Salamander Grand Piano のサンプル。エレピとベースは、作者が作った物理モデリング音源で書き出した音） |
| テストと CI | Vitest / Playwright / cargo test / GitHub Actions（Windows・Ubuntu） |

- **画面から分けた音楽の中身**：MIDI の解析、コードの理論と移調、テキストの進行の読み取り、ボイシングの形と進行に沿った選び方、練習の判定は、画面・音・ブラウザに頼らない TypeScript の層（`src/domain/`）にまとめています。ボイシングの形は、4,320 件の正解の表で固定しています。
- **なめらかな再生**：Voicing Loop は `Tone.Transport` を 1 つの時計にし、再生ヘッドは React の再描画を通さず `requestAnimationFrame` で直接描いています。一時停止や停止では、音量を短く絞ってから音を止め、プツッという音を防いでいます。
- **手元で完結するデータと、確かめられるリリース**：データは外部に送りません。リポジトリには個人の情報の自動検査、npm と RustSec の脆弱性の検査を入れ、リリースでは「テストを通したツリー」と「公開したツリー」が同じことと、配布ファイルの `SHA256SUMS` を確かめています。
- **AI と分担した開発**：要件・採否の最終判断・受け入れの基準は作者が持ち、設計案づくり・作業の指示・実装・検証を AI と分担しています。テストと検査の関門を先に決め、そこを通った物だけを入れる進め方です。

設計と記録の案内は [docs/README.md](docs/README.md)。

</details>

<details>
<summary>開発・ビルド（開発者向け）を開く</summary>

### 前提条件

- [Node.js](https://nodejs.org/en/download) 22 系と npm
- [Rust / Cargo](https://rustup.rs/)（Windows は MSVC toolchain）
- [Tauri 2 の前提条件](https://v2.tauri.app/start/prerequisites/)（C++ Build Tools、WebView2 など）

### 開発起動

```bash
npm ci
npm run dev          # ブラウザ開発画面 (http://localhost:1420 / メモリ内 Deck)
npm run tauri -- dev # Windows デスクトップアプリとして起動
```

### ビルド

```bash
npm run build                        # Web フロントエンドのビルド
npm run tauri -- build               # Windows 実行ファイル・配布物のビルド
npm run tauri -- build --no-bundle   # インストーラーを作らず exe のみビルド
```

### テストと検査

```bash
npm run lint
npm test
npm run test:e2e
npm run security:scan
npm run validate:docs-layout
cargo test --manifest-path src-tauri/Cargo.toml --locked
```

作業中は `npm run test:fast`、機能単位では `npm run test:feature`、高負荷・音声を含む全件検証には `npm run test:full:all` を使います。

</details>

- [設計・ドキュメントの案内（docs）](docs/README.md)
- [変更の記録（CHANGELOG）](CHANGELOG.md)

## ライセンス

**本リポジトリはオープンソースではありません。** ソースコードは閲覧・評価目的で公開しています。
利用・実行・改変・再配布等の条件は [LICENSE](LICENSE) を確認してください。著作権者の書面による許可なく、商用利用・改変・再配布はできません。

同梱する音源・書体のライセンスは以下のとおりです。

- **Salamander Grand Piano V3**（ピアノ音色、Alexander Holm）：CC BY 3.0（`src/audio/assets/salamander-piano/`）
- **エレピ・ベースの音**：作者が作った物理モデリング音源で書き出した音
- **同梱書体**（HarmoDeck Sans・HarmoDeck Sans JP〔IBM Plex Sans・IBM Plex Sans JP の切り出し。予約名のため名前を付け替え〕・Anton・Fraunces・Inter・Noto Sans JP・Noto Sans Symbols 切り出し・IBM Plex Mono）：SIL Open Font License 1.1（`src/assets/fonts/`、IBM Plex Sans のライセンスは `public/OFL-IBM-Plex-Sans.txt`）
