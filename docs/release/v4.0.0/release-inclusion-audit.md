# v4.0.0 公開内容の確認

対象はローカル `master` `d2ac040a` から作成したリリース。公開側の比較元は v3.2.0 `47c8c21c`。

## 版とアプリ名(B2)

6 ファイルとも **4.0.0**、アプリ名は **HarmoDeck** です。`npx vitest run src/buildInfo.test.ts` は **PASS(2 件)**。

| ファイル | 値 |
|---|---|
| `package.json` / `package-lock.json`(L3・L9) | `4.0.0` |
| `src-tauri/Cargo.toml` / `src-tauri/Cargo.lock`(`loop-vault`) | `4.0.0` |
| `src-tauri/tauri.conf.json` | `productName: "HarmoDeck"`・`mainBinaryName: "HarmoDeck"`・`version: "4.0.0"`・`identifier: "com.takuyakou.loopvault"` |
| `src/buildInfo.test.ts` | `RELEASE_VERSION = "4.0.0"` |

## 公開側にだけ残っているファイル(B6)

`git diff --diff-filter=D --name-status 47c8c21c HEAD` の **38 件**。すべて今までの版で意図して消した物で、黙って消える物はありません。

| 公開側にだけ残っているファイル | 件数 | 扱い |
|---|---|---|
| 1 本にまとめた e2e の spec(`p15-split`・`p17-01-screens`・`p17-02-screens`・`p23-33-fix-1-key-roundtrip`・`p23-59-polish`・`p23-60-dojo-tone`・`p24-02-resume-go`・`p24-03-samples`・`p24-04-advanced-break`・`p24-fix-1-photos`・`p25-07-bar-row`・`p25-08-source-row`・`p25-v-ear`・`p25-v-steady`・`p25-v-text`・`p25-v13-resume`・`p25-v23-next-chord`・`p25-v24-fixes`・`p25-v25-fixes`・`p25-v26-fixes`・`p25-v31-card-hover`・`p25-v32-sheet-settings`・`p25-v33-fixes`・`p25-v37-voicing-braces`・`p5-26-2-voicing-slots`・`p89-home-continue`・`p12-dojo-home-layout`・`p12-master251-fingering-profile`・`bass-recording-integrity`・`dojo-single-advance`・`p16-ear-a11y`) | 31 | v3.3.0 の P26 B3(「spec を 1 本にまとめる」)。中身は `p24-05-text-unified`・`p24-07`・`p23-47-fix-4-ui`・`p23-10-vault-list` などの今の spec に移してあり、移した先は各 spec の「moved here in P26 B3」の注記に書いてあります。 |
| `p25-v47-hscroll`・`vl-13-screens` | 2 | v3.3.0 の P26 B4(写真を撮るためのテストを回帰のゲートから外した)。写真は各版の記録に残しています。 |
| `src/components/ProgressionTagsEditor.tsx`・`ProgressionTagsEditor.test.tsx` | 2 | v3.3.0 の P26 C3b。進行のページを新しい形にした時にタグの窓ごと消しました(タグは進行のページのタグ欄と Vault の右の欄で扱います)。 |
| `src/views/chord-dojo/master251Clock.ts`・`master251Clock.test.ts` | 2 | P29-01 で 2-5-1 Master を共通のボイシング・トランスポートに載せ替え、拍の時計は画面側の `audibleBeat` に一本化しました(コミット `0aa6c761`)。 |
| `src/domain/chordDojo/originalPractice.midi.test.ts` | 1 | P28-02 で Original Practice のボイシングを旧 MIDI から切り離して作り直したため、旧 MIDI 前提のテストを消しました(コミット `60902aa5`)。中身は今の Original Practice のテストが受け持っています。 |

## 個人情報・実機・画像の確認(B6)

| 確認対象 | 結果 |
|---|---|
| 開発機パス(開発ドライブの作業フォルダ・Windows のユーザー欄のパス・作業フォルダ名) | 追跡ファイルのスキャン(`npm run security:scan`)= **PASS**。新しく入った物はありません。`AGENTS.md` にあるのは書き方の例、テストにあるのは検査用の架空のパスです。公開済みの `docs/archive/`・`docs/release/` の記録は書き換えていません。 |
| 和声ラボの元にした資料 | `git ls-files` に `reference-notes`・`P27-reference` を含むファイルは **0 件**(ツリーに入れていません)。 |
| 画像 | 基準の写真(e2e)は V401-01 で `e2e/visual.spec.ts-snapshots/` の 8 枚を撮り直しました(ヘッダーのミュートボタン・Vault 右ペインの削除ボタン・横スクロール解消)。どれも合成のデータだけの画面です(個人の Vault は使いません)。README の画像とデモの GIF は撮り直していません。 |
| P27〜P29 で増えた文書・データ | `docs/designs/`・`docs/current/`・`docs/contracts/`・`docs/release/v4.0.0/`・和声ラボと 2-5-1 Master のカリキュラム(コード内のデータ)を確認。個人のパス・実機の名前・メール・個人の Vault の名前はありません。 |
| 機器名・メール・ほかのサイトの名前 | 新しく入った物はありません。 |
| MIDI・音声・動画 | 追跡している音源は今までと同じ **33 個**(Salamander Piano 8・FreePats Bass 25)。新しい録音・私物の MIDI は入っていません。 |
| 公開できない言葉 | `npm run validate:docs-layout -- --release` は **`.local/publish-words.txt` が無いため実行できず**(`FAIL — --release needs .local/publish-words.txt`)。通常モード(`npm run validate:docs-layout`)は **PASS**(並び・パス・import・語は一貫。語リストが無いため語検査のみ skip 表示)。公開用コミットのメッセージと About 欄の語は、公開側の確認時に人間の手元で確かめてください。 |

個人の AppData は確認対象にしていません。`docs/reports/` には何も足していません。
