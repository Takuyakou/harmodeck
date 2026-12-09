# v4.3.1 の検証（引き継ぎ・監査・最後のゲート）

対象は `release/v4.3.1`（ローカル `master` `4051dd43` から）。比較元は `origin/master` `462b818b`（v4.3.0 の文書の直し）。

## FULL（AGENTS.md の 7）

`npm run test:full:all` を HEAD **`4051dd43`** で 2 回流しました（作業ツリーは、この版の文書の下書きだけ）。

- ビルドの同一性: 2 回とも `build identity: PASS — dist is the fixture build of 4051dd43`。
- 軽い段: Source contracts・AI handoff・Phase docs・Class lint・Runner contracts（57/57）・Privacy scan・Docs layout・E2E TypeScript・Production build・Repository ESLint・App TypeScript は、2 回ともすべて PASS。
- **Vitest full: PASS 7627 / 7628**（1 つは元からの todo）。2 回とも同じ。
- **Playwright full (all light)**:

| 回 | 結果 | 赤 |
|---|---|---|
| 1 | 1708 passed / 4 failed / 10 skipped | `p23-17-text-intake` V47・`p23-20-voicing-loop-practice` C4・`v431s-menu-common-bpm` V431s D（Voicing Loop）・`v431s-voicing-card-clicks` V431s C |
| 2 | 1710 passed / 2 failed / 10 skipped | `p23-62-bass-stage` コード進行のベースの報告写真・`warm-01-cof` 1600×965 |

- 赤は、その spec だけを 2 回ずつ流しました。
  - `p23-17` V47・`p23-20` C4・`v431s-menu-common-bpm` V431s D・`warm-01-cof`: 2 回とも緑。揺れとして通しました。
  - `v431s-voicing-card-clicks` V431s C（ピアノ 100ms のプツ 1）: 1 回赤・1 回緑。V431s C（ピアノの側）は v4.3.2 への持ち越しです。
  - `p23-62-bass-stage` の報告写真: 2 回とも赤。V431-A で、コード進行のベースは開くとランダムなプリセットの問題で始まるようになりました。長いプリセットだとお手本が 20 秒の待ちに収まりません。同じ spec の後半と同じく、生成の進行を選んでから聴く形にテストを直しました（`7646ba66`、期待の値は変えていません）。直した後は 3 回とも緑。
- **Playwright heavy pass**（`--workers=2`）: **PASS 97 / 97**。
- **Playwright real-time audio**（`--workers=1`）: **PASS 16 / 16**。
  - FULL は light が赤だとそこで終わるので、この 2 段は `7646ba66` で、FULL と同じ spec の一覧・ワーカー数で別に流しました。

## データの引き継ぎ（B4）

- `identifier` `com.takuyakou.loopvault`・AppData の `loopvault`・Vault の `fileVersion` 1・`harmony-lab-v1.json`・すべての `loop-vault:*` キーは v4.3.0 から変えていません。
- `git diff 8f97e84f..HEAD -- src` に、新しい `loop-vault:` のキーはありません。
- コード進行のベースの練習のファイルの検査（`practiceRepository.ts` の schema）を、プリセットの出どころと 16〜48 拍の区間を受け付ける形に広げました（V431-A）。
  - 前の版のファイルは、そのまま読めます。
  - プリセットの記録が入ったファイルは、v4.3.0 以前の検査では弾かれます。リリースノートの引き継ぎに書きました。
- 流したテスト（**PASS**）: `npx vitest run src/storage src/store src/domain/harmonyLab src/domain/customDrill/records.test.ts src/features/bass-practice` → **833 passed・1 todo**。

## セキュリティと依存の監査（B5）

| コマンド | 結果 |
|---|---|
| `npm run security:scan` | **PASS**（Tracked security scan PASS・出力は伏せ字） |
| `npm run security:audit` | **PASS**（high 以上は 0。low 1 件は開発用の依存の奥） |
| `cargo audit --file src-tauri/Cargo.lock`（cargo-audit 0.22.2） | **EXIT=0**・警告 0 |

- 最初の `cargo audit` では、v4.3.0 の後（2026-12-06）に出た serde_json 1.0.154 の 3 件（RUSTSEC-2026-0649・0650・0659）と、yanked の serde 1.0.229 が出ました。
- `cargo update -p serde_json -p serde` で、serde_json 1.0.157・serde 1.0.230 に上げました（`5963ab97`）。
- その後の `cargo test --manifest-path src-tauri/Cargo.toml --locked` は **55 passed**。

## 依頼の外で変えた物

- `e2e/p23-62-bass-stage.spec.ts` の報告写真のテスト（上の FULL の 2 回目）。
- `src-tauri/Cargo.lock` の serde_json・serde（上の B5）。
- `scripts/release/prepare.mjs`: ビルドの出力を、`cargo metadata` の `target_directory`（`.cargo/config.toml` で共有している target）から探すようにしました。共有の target には同じ名前の前のビルドが残りうるので、このビルドを始めた後に書かれたファイルだけを受け取ります（`86cd45de`）。検査は弱めていません。
- `src-tauri/tauri.conf.json` に `bundle.useLocalToolsDir: true` を足しました。
  - tauri-cli 2.13 は、WiX と NSIS の置き場を `%LOCALAPPDATA%\tauri\WixTools-3.14.1`・`NSIS-3.13` に変えました。
  - この作業の環境では、そこに新しいフォルダを作れず、`os error 183` で止まりました。
  - 道具は、target の `.tauri` に置きます。インストーラーを作る時だけの設定で、アプリの動きは変わりません。
- FULL のビルドでは、`ESBUILD_BINARY_PATH` でローカル master の木の `esbuild.exe` を使いました。
  - この worktree に `npm ci` で入れた `esbuild.exe` は、中身が同じ（SHA-256 一致）です。それでも、そのパスから動かすと、一時ファイルの削除が `Access is denied` で止まりました（3 回）。
  - 環境の問題で、検査の中身は変えていません。
