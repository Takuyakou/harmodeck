# v3.3.0 公開内容の確認

対象はローカル `master` `0e6f67b9`(R0 の後)から作成したリリース。公開側の比較元は v3.2.0 `47c8c21c`。

## 公開側にだけ残っているファイル(B2)

`git diff --diff-filter=D --name-status 47c8c21c release/v3.3.0` の **35 件**。すべて P26 で意図して消した物で、黙って消える物はありません。

| 公開側にだけ残っているファイル | 件数 | 扱い |
|---|---|---|
| 1 本にまとめた e2e の spec(`p15-split`・`p17-01-screens`・`p17-02-screens`・`p23-33-fix-1-key-roundtrip`・`p23-59-polish`・`p23-60-dojo-tone`・`p24-02-resume-go`・`p24-03-samples`・`p24-04-advanced-break`・`p24-fix-1-photos`・`p25-07-bar-row`・`p25-08-source-row`・`p25-v-ear`・`p25-v-steady`・`p25-v-text`・`p25-v13-resume`・`p25-v23-next-chord`・`p25-v24-fixes`・`p25-v25-fixes`・`p25-v26-fixes`・`p25-v31-card-hover`・`p25-v32-sheet-settings`・`p25-v33-fixes`・`p25-v37-voicing-braces`・`p5-26-2-voicing-slots`・`p89-home-continue`・`p12-dojo-home-layout`・`p12-master251-fingering-profile`・`bass-recording-integrity`・`dojo-single-advance`・`p16-ear-a11y`) | 31 | P26 B3(「spec を 1 本にまとめる」)。中身は `p24-05-text-unified`・`p24-07`・`p23-47-fix-4-ui`・`p23-10-vault-list` などの今の spec に移しました。どの spec に移したかは、各 spec の「moved here in P26 B3」の注記に書いてあります。 |
| `p25-v47-hscroll`・`vl-13-screens` | 2 | P26 B4(写真を撮るためのテストを回帰のゲートから外した)。写真は `docs/release/` の各版の記録に残しています。 |
| `src/components/ProgressionTagsEditor.tsx`・`ProgressionTagsEditor.test.tsx` | 2 | P26 C3b で、進行のページを新しい形にした時にタグの窓ごと消しました(タグは進行のページのタグ欄と Vault の右の欄で扱います)。 |

## 個人情報・実機・画像の確認(B6)

| 確認対象 | 結果 |
|---|---|
| 開発機パス(開発ドライブの作業フォルダ・Windows のユーザー欄のパス・作業フォルダ名) | 新しく入った物はありません。`AGENTS.md` にあるのは書き方の例、テストにあるのは検査用の架空のパスです。公開済みの `docs/archive/`・`docs/release/` の記録は書き換えていません。 |
| 和声ラボの元にした資料 | `git ls-files` に `reference-notes`・`P27-reference` を含むファイルは **0 件**(ツリーに入れていません)。 |
| 新しい画像 | 撮り直したのは README 用の 3 枚(`docs/images/v3-chord-dojo.png`・`v3-vault.png`・`v3-voicing-loop.png`)だけです。どれも production ビルドを Playwright で開き、合成のテキスト進行 4 件(フォルダ「制作中」)だけで撮り、実機名・個人の進行名・個人のパス・録音は写していません。デモの GIF とほかの画像は撮り直していません。 |
| 基準の写真(e2e) | `practice`・`vault`・`progression-detail-default`・`capture-analysis-results` の 4 枚が v3.2.0 から変わっています。どれも合成のデータだけの画面です(個人の Vault は使いません)。 |
| P26・P27 で増えた文書・データ | `docs/designs/`・`docs/current/`・`docs/contracts/`・`docs/release/v3.3.0/`・和声ラボのカリキュラム(コード内のデータ)を確認。個人のパス・実機の名前・メール・個人の Vault の名前はありません。 |
| 機器名・メール・ほかのサイトの名前 | 新しく入った物はありません。今までの合成のテストの名前と、公開済みのリリース記録の中だけです。 |
| MIDI・音声・動画 | 追跡している音源は今までと同じ Salamander Piano 8 個と FreePats Bass 25 個。新しい録音・MIDI は入っていません。 |
| 公開できない言葉 | `node scripts/docs-layout/validate.mjs --release` で、追跡しているテキスト **4,232 ファイルを調べて 0 件**(B6 の下見。B8 で公開用コミットのメッセージ・リリースの本文・About 欄の文も渡して、もう一度確かめます)。 |

個人の AppData は確認対象にしていません。`docs/reports/` には何も足していません。
