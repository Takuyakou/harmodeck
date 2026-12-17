<div align="center">

<img src="public/loop-vault-icon.svg" width="88" height="88" alt="HarmoDeck">

<h1>HarmoDeck</h1>

日本語 | [English](README.en.md)

[![Security and test gates](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml/badge.svg)](https://github.com/Takuyakou/harmodeck/actions/workflows/security.yml)
[![Latest release](https://img.shields.io/github/v/release/Takuyakou/harmodeck)](https://github.com/Takuyakou/harmodeck/releases/latest)
![Platform: Windows x64](https://img.shields.io/badge/platform-Windows%20x64-blue)
![Privacy: 100% Local](https://img.shields.io/badge/privacy-100%25%20local-42d8c6)

**「いいな」で終わるコード進行を、自分の引き出しに変える Windows アプリ。**

HarmoDeck は、コード進行を **貯める（Deck）**・**弾き回す（Voicing Loop）**・**鍛える（Chord Dojo・和声ラボ・耳・ベース）** の 3 つを 1 つにまとめた作曲・練習用の Windows デスクトップアプリです。データは手元の PC に保存し、外部へ送りません。
**Song Practice** では、MIDI を読み込み、実際の鍵盤で一節ずつ練習できます。五線譜・縦ロール・鍵盤には指番号の候補を表示できます。[v5.0.0 の変更点](docs/release/v5.0.0/release-notes.md)


※ 旧称：**Loop Vault**（v3.3.0 までのデータはそのまま引き継げます）

[![Windows 版をダウンロード](https://img.shields.io/badge/Windows%20%E7%89%88%E3%82%92%E3%83%80%E3%82%A6%E3%83%B3%E3%83%AD%E3%83%BC%E3%83%89-42d8c6?style=for-the-badge&logo=windows&logoColor=0b1220)](https://github.com/Takuyakou/harmodeck/releases/latest)

</div>

---

![Voicing Loop：現在と次のコード、左右の運指、進行タイムライン、88 鍵盤](docs/images/v3-voicing-loop.png)

*画像は撮影用に作成した合成データで表示しています。個人の Deck・MIDI・録音は含みません。*

![デモ：テキストからカードを作って形を変える → Voicing Loop で流す → Chord Dojo の 1 問](docs/images/v3-demo.gif)

*25 秒のデモ（音なし）。テキストの取り込み → Voicing Loop での反復（再生ヘッド・運指・88 鍵盤）→ Chord Dojo。すべて合成データで撮っています。*

---

## HarmoDeck の 3 本柱

<table>
<tr>
<th width="33%">① 貯める<br><small>取り込む・Deck</small></th>
<th width="33%">② 弾き回す<br><small>Voicing Loop</small></th>
<th width="33%">③ 鍛える<br><small>Chord Dojo・Custom Drill</small></th>
</tr>
<tr>
<td valign="top">

MIDI ファイルやコード譜テキストから進行を取り込み、音を聴きながら不要な音・コード名・区切りを整えて Deck に蓄えます。フォルダ分け・並べ替え・度数やコード名での検索・DAW への MIDI ドラッグ＆ドロップにも対応します。

</td>
<td valign="top">

保存した進行を、現在と次のコード・左右の運指・タイムライン・88 鍵盤を見ながら反復できます。6 種類のボイシング形（基本／シェル／ルートレス A・B／シェル＋上の三和音／4 度積み／トップライン）と、MIDI 鍵盤の弾き合わせ判定を備えます。試聴と MIDI 鍵盤の音は、ピアノとエレピから選べます。エレピとベースは、作者が作った物理モデリング音源の音です。

</td>
<td valign="top">

ガイド練習・定番の進行・2-5-1 Master・耳で弾く・ボイシングドリル・和声ラボでコードと和声を身体に入れ、Bass Practice でベースの耳と演奏も鍛えられます。アプリに無い練習は、Custom Drill で AI に書かせて取り込めます。

</td>
</tr>
</table>

> [!TIP]
> MIDI 鍵盤がなくても、画面の操作だけで取り込み・編集・練習まで使えます。Deck が空でも、Chord Dojo・和声ラボ・サンプル進行 3 件からすぐ始められます。

## 主な画面

<table>
<tr>
<td width="50%" valign="top">

### ホーム

今日のループ・続きから・最近入れた進行・自分の引き出しを 1 画面にまとめ、その日の入口になります。コードを押して音を鳴らし、Voicing Loop・Chord Dojo・進行エディタへそのまま移れます。

<img src="docs/images/v3-home.png" width="100%" alt="ホーム画面">

</td>
<td width="50%" valign="top">

### 取り込む ＆ 進行エディタ

MIDI ファイルとコード譜テキストに対応。解析前にパートの役割を確認でき、解析後は音の除外・追加・高さ変更、コード名の修正、分割・結合、小節の削除と詰め直しができます。元の MIDI は書き換えません。

<img src="docs/images/v3-correction-workspace.png" width="100%" alt="進行エディタ">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Deck

キー帯・コード名／度数検索・お気に入り・取り込み元・長さ・タグで絞り込めます。右のプレビューで響きを確かめ、DAW へ渡すか、Voicing Loop・Chord Dojo・Bass Practice へ送れます。

<img src="docs/images/v3-vault.png" width="100%" alt="Deck 画面">

</td>
<td width="50%" valign="top">

### Chord Dojo

ガイド練習（Lv1〜Lv8＋総合）・定番の進行・2-5-1 Master・耳で弾く・ボイシングドリル・和声ラボを 1 か所に。MIDI 鍵盤がなくても「弾けた / まだ」の自己判定で進められます。

<img src="docs/images/v3-chord-dojo.png" width="100%" alt="Chord Dojo">

</td>
</tr>
<tr>
<td width="50%" valign="top">

### Bass Practice

度数・リズム・ルートの動き・コード進行のベースを聴いてまねる 4 種類と、MIDI のベースラインに合わせる練習。録音して 1 音ずつタイミングと音程を確かめられ、4 弦／5 弦・左右利き手・フレット範囲にも対応します。

<img src="docs/images/v3-bass-practice.png" width="100%" alt="Bass Practice">

</td>
<td width="50%" valign="top">

### Custom Drill

アプリに無い練習を、AI（ChatGPT・Claude・Gemini）に書かせて取り込めます。バッキングのリズム・単音ライン・コード進行の 3 種類を、聴く → 型だけ → ゆっくり → 目標テンポ → クリックなし の 5 つの段階で進めます。

<img src="docs/images/v4-custom-drill.png" width="100%" alt="Custom Drill">

</td>
</tr>
</table>

---

## ダウンロードとはじめかた

[最新版のリリースページ](https://github.com/Takuyakou/harmodeck/releases/latest)の「Assets」から、使い方に合わせて選んでください。

| ファイル | 使い方 |
| --- | --- |
| `HarmoDeck_<version>_x64-setup.exe` | **インストールして使う。** 起動して案内に従ってインストール（日本語インストーラー対応） |
| `HarmoDeck_<version>_x64_ja-JP.msi` | Windows Installer 形式を使いたい場合 |
| `HarmoDeck.exe` | インストールせず単体で起動したい場合 |
| `SHA256SUMS` | ダウンロードしたファイルの SHA-256 照合用 |

1. 上のセットアップ版をダウンロードしてインストールします
2. 起動したら、目的に合わせて始めます
   - **手元の MIDI や好きな進行から**：左の「取り込む」から MIDI をドロップ（またはテキストでコード名を入力）→ 音を確認して Deck へ保存 → Voicing Loop で練習
   - **まずは定番や基礎から**：Deck が空のままでも、Chord Dojo の「ガイド練習」「和声ラボ」「定番の進行」「2-5-1 Master」をすぐ開始。Deck の「サンプル進行を 3 件入れて試す」も使えます
3. MIDI 鍵盤を使う場合は、画面上部の「MIDI」から接続します（一度つなぐと次回から自動で再接続します）

> [!NOTE]
> Deck・設定・練習記録・録音は、すべて手元の PC 内に保存します。MIDI ファイルや録音を外部サーバー・外部 AI へ送信する機能はありません。「設定」→「データ」から保存場所の確認、Deck の書き出し・読み込み、自動バックアップからの復元ができます。この README の画像はすべて合成データで撮影しており、個人の Deck・MIDI・録音は含まれていません。

---

## 動作環境と気をつけること

- **対応 OS**：Windows（x64）。[Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) が必要です（Windows 11 には標準で含まれています）
- **配布物の署名**：配布ファイルにはコード署名がまだありません。Windows の警告が表示された場合は、配布元がこのリポジトリの Releases であることと `SHA256SUMS` を確認してください
- **MIDI 解析**：完全な自動採譜ではありません。メロディ・装飾音・複雑な和声などは、進行エディタで音を聴きながら確認・調整する前提で設計しています
- **運指・拍子の範囲**：表示される運指は練習の目安です（手の大きさ等に合わせて編集・固定できます）。Voicing Loop の対応拍子は一定の 1/4〜12/4 です

<details>
<summary>技術構成と設計を開く</summary>

| 領域 | 使っている物 |
| --- | --- |
| デスクトップ | Tauri 2 / Rust（ファイルへの保存、DAW への MIDI のドラッグ＆ドロップ、MIDI 鍵盤の入力（midir）） |
| 画面 | React 18 / TypeScript / Vite 7 / Tailwind CSS |
| 状態とデータの約束 | Zustand / Zod（保存の境界での検証と、古い版のデータの読み込みテスト） |
| 音 | Tone.js（ピアノは Salamander Grand Piano のサンプル。エレピとベースは、作者が作った物理モデリング音源で書き出した音） |
| テストと CI | Vitest / Playwright / cargo test / GitHub Actions（Windows・Ubuntu） |

- **画面から分けた音楽の中身**：MIDI の解析、コードの理論と移調、テキストの進行の読み取り、ボイシングの形と進行に沿った選び方、練習の判定は、画面・音・ブラウザに頼らない TypeScript の層（`src/domain/`）にまとめています。Vitest 7,500+ 件・Playwright（画面・見た目・アクセシビリティ）1,500+ 件・Rust 54 件のテストで、変更のたびに確かめています。ボイシングの形は、4,320 件の正解の表で固定しています。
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

作業中の確認には `npm run test:fast`、機能単位は `npm run test:feature`、全件検証は `npm run test:full -- --fresh` を用意しています。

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
