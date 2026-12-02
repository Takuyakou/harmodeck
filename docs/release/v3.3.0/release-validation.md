# v3.3.0 の検証

比較元は公開 v3.2.0 `47c8c21c`。リリース候補の元はローカル `master` `0e6f67b9`(R0 の後)。公開コミットは比較元を親とする 1 コミットで作り、全体テストにかけた候補ツリーと同一のツリーを使います。

## 版と保存データ

版は `package.json`、`package-lock.json` の 2 か所、Tauri 設定、`Cargo.toml` と `Cargo.lock` で 3.3.0 に統一しました。

| 保存先・形式 | v3.2.0 → v3.3.0 | 根拠 |
|---|---|---|
| Vault `loopvault/txt-jazz-v3/data.json` | 2 → 2(色々な分類がある時は 3 → 3)。**フォルダか「自分で並べた順」を使った Vault だけ 4** | `src/domain/schema.ts`、`src/domain/repository.ts` |
| Vault の `folders`・行の `folderId`・行の `vaultOrder` | 新規(P26 C5・C8)。使っていない Vault は v3.2.0 と同じバイト(`folders` を書かない) | 同上 |
| 和声ラボ `harmony-lab-v1.json` | 新規(`fileVersion` 1)。**別のファイル**に保存し、ほかの記録のファイルには触れない | `src/domain/harmonyLab/records.ts`、`src/domain/harmonyLab/types.ts` |
| Chord Dojo `chord-dojo-v1.json` | 4 → 4 | `src/domain/chordDojo/store.ts` |
| 練習記録 `loopvault/practice-v1.json` | 2 → 2 | `src/features/bass-practice/infra/repository/practiceRepository.ts` |
| ガイド基礎・上級 `guided-course-v1.json`、`guided-course-advanced-v1.json` | 共に 1 → 1 | 各ガイドの `store.ts` |

`src/domain/schema.ts` の変更は 2 つだけです。Vault の封筒が読む `fileVersion` に 4 を足したこと(先の版として扱うのは 5 から)と、保存のブロックに `folderId`・`vaultOrder` を足したことです。`src/domain/repository.ts` の `canonicalVaultJson` は、フォルダも並べた順も使っていない Vault を v3.2.0 と同じ形(`folders` を書かない・`fileVersion` 2 か 3)で書き、使っている Vault だけ `fileVersion` 4 で書きます。

## v3.2.0 で保存した Vault を v3.3.0 で開く

- 準備段階のテスト(リポジトリに入っている):`src/domain/repository.test.ts` の「v3.3.0: writes a Vault without folders or own order as v3.2.0 did, and one with them as v4」= **PASS**。
- v3.2.0 の書き方(`canonicalVaultJson`)で作った Vault(合成の進行 3 件・`fileVersion` 2・`folders` も `folderId` も `vaultOrder` も無い)を、v3.3.0 の `parseVaultFileJson` で読む一時テスト = **PASS**。
  - 3 件ともそのまま開け、`folders` は空として読めました。
  - 開いた後に v3.3.0 で保存すると、`fileVersion` 2・`folders` の無い v3.2.0 と同じ形(値も同じ。キーの順だけが書き手で変わる)で書けました。
  - 一時テストはリポジトリに入れていません(`REL-04 B4 temp (v3.3.0)`)。
- 個人の AppData は使いません。

## v3.3.0 で保存した Vault を v3.2.0 で読む

公開 v3.2.0 のコード(`47c8c21c` の一時の作業場所)で、v3.3.0 が書いた 2 つの Vault を `parseVaultFileJson` で読みました。

| ファイル | 中身 | v3.2.0 の読み | 期待 |
|---|---|---|---|
| (a) | フォルダも並べた順も無い、合成の進行 3 件(`fileVersion` 2) | `ok: true`・3 件とも残る(捨てられた行 0) | 通り |
| (b) | (a) にフォルダ 1 つ(制作中)と、並べた順の付いた行 1 つ(`fileVersion` 4) | `ok: false`・`kind: "future-version"`・`fileVersion: 4`(読み取り専用で開く道) | 通り |

(a) の 3 件は 1 件も捨てられず、(b) は「新しい版で保存された」として中身を消さずに断られました。一時の作業場所は `git worktree remove` で片付けました(テストはコミットしていません)。

## 和声ラボの記録が無い時

v3.2.0 から上げた直後は `harmony-lab-v1.json` が無いので、和声ラボは空の進み具合から始まります。`HarmonyLabRepository.load()` にファイルが無い時の一時テストで、`units` が空・`circleOfFifthsKeys` が空・`lastResume` が無いことを確かめました(**PASS**。一時テストはコミットしていません)。

## 依存の監査

- npm:`npm run security:audit`(全依存と本番依存)とも **0 件**。
- Rust:`cargo audit --file src-tauri/Cargo.lock`(リポジトリの一番上、`.cargo/audit.toml` の理由つき ignore 込み)で **脆弱性 0 件**(484 クレート、ignore 11 件はすべて Tauri 系・tauri-plugin-opener 由来の unmaintained / unsound の警告。理由は `.cargo/audit.toml`)。
- 公開リポジトリに開いている RUSTSEC の Issue は **0 件**(`gh issue list --state open`)。

## 準備段階の対象テスト

R0 の Vault の変更に対して、`npx vitest run src/domain src/store src/storage src/views/vault --maxWorkers=6 --testTimeout=30000` の **4,882 件(356 ファイル・2 skipped・1 todo)が全部通りました**。E2E は `e2e/p23-10-vault-list.spec.ts`・`e2e/progression-workspace.spec.ts`・`e2e/vl-15-progression-picker.spec.ts` の **36 件が全部通りました**。

公開側との差と個人情報の確認は [公開内容の確認](release-inclusion-audit.md) に記録します。最終候補の全体テストと Rust テストの実行値は公開前確認と公開後の作業報告に記録します。検証と配布が同一のツリーになるよう、最終コミット ID と実行後の数値は検証対象の外に置きます。
