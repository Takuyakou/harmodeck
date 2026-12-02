# v4.0.0 の配布ファイル

FULL を通した `release/v4.0.0` の HEAD から `npx tauri build` で作り、GitHub に上げる名前で `D:\dev\lv-handoff\release\v4.0.0\` に置きます。配布物は起動しません。大きさ・SHA-256・作った時刻は、v3.3.0 と同じく公開前確認(P-1)と公開後の作業報告に記録し、このファイルには測った値を持ち込みません(検証したツリーと配布したツリーを同じにするため)。

| GitHub に上げる名前 | 中身 |
|---|---|
| `HarmoDeck_4.0.0_x64-setup.exe` | NSIS のインストーラー(おすすめ) |
| `HarmoDeck_4.0.0_x64_en-US.msi` | MSI 形式のインストーラー |
| `HarmoDeck.exe` | インストールせずに使える版 |
| `SHA256SUMS` | 上の 3 つの SHA-256 |

- アプリ名の変更に合わせ、配布ファイル名も v3.3.0 の `Loop.Vault_...` / `loop-vault.exe` から **`HarmoDeck_...` / `HarmoDeck.exe`** に変わりました(`src-tauri/tauri.conf.json` の `productName`・`mainBinaryName` と `src-tauri/Cargo.toml` の `[[bin]]`)。アプリ識別子 `com.takuyakou.loopvault` は変わりません。
- 署名はしません(今までと同じ)。PDB は配布しません。
- ソースのパスを残さないため、`CARGO_ENCODED_RUSTFLAGS` の `--remap-path-prefix` で作業フォルダ・`%USERPROFILE%\.cargo`・`%USERPROFILE%` を置き換え、MSVC のリンカーに `/PDBALTPATH:%_PDB%` を渡します(B9 で確かめる)。
- `SHA256SUMS` は `sha256` 小文字 64 桁 + 半角スペース 2 個 + ファイル名の 3 行、UTF-8(BOM なし)・LF で作ります。
