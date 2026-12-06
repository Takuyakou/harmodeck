# v4.3.0 の配布ファイル

FULL を通した `release/v4.3.0` の HEAD から `npx tauri build` で作り、GitHub に上げる名前で `D:\dev\lv-handoff\release\v4.3.0\` に置きます。配布物は起動しません。大きさ・SHA-256・作った時刻は、公開前確認（P-1）と公開後の作業報告に記録し、このファイルには測った値を持ち込みません（検証したツリーと配布したツリーを同じにするため）。

| GitHub に上げる名前 | 中身 |
|---|---|
| `HarmoDeck_4.3.0_x64-setup.exe` | NSIS のインストーラー（日本語 UI） |
| `HarmoDeck_4.3.0_x64_ja-JP.msi` | MSI 形式のインストーラー（日本語 UI） |
| `HarmoDeck.exe` | インストールせずに使える版 |
| `SHA256SUMS` | 上の 3 つの SHA-256 |

- アプリ名 `HarmoDeck`・実行ファイル名 `HarmoDeck.exe`・識別子 `com.takuyakou.loopvault` は v4.2.0 から変わりません。
- 署名はしません（今までと同じ）。PDB は配布しません。
- ソースのパスを残さないため、`CARGO_ENCODED_RUSTFLAGS` の `--remap-path-prefix` で作業フォルダ・`%USERPROFILE%\.cargo`・`%USERPROFILE%` を置き換え、MSVC のリンカーに `/PDBALTPATH:%_PDB%` を渡します（prepare の検査で確かめる）。
- `SHA256SUMS` は `sha256` 小文字 64 桁 + 半角スペース 2 個 + ファイル名の 3 行、UTF-8（BOM なし）・LF で作ります。
- 同梱する音のうち、エレピとベースは作者が作った物理モデリング音源で書き出した物です（音源の中身・ソース・WASM は含みません）。名前は出しません。
- Social Preview（`harmodeck-social-preview-1280x640.png`）は配布物ではなく、GitHub の Settings → Social preview にアップロードする画像です。
