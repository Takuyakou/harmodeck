# 機能(画面ごと)

HarmoDeck（旧称 Loop Vault）の画面ごとの機能です。画面の名前はサイドバー(`src/components/AppShell.tsx`)に合わせ、Vault の中で開く進行エディタも 1 つの画面として書きます。画面上部の帯(試聴の音色・BPM・メトロノーム・音量・MIDI の状態)は、どの画面でも同じです。

## Song Practice

Song Practice で MIDI ファイルを開くか、画面にドロップしてください。左右のパートを割り当て、曲一覧から開いて練習する小節を選べます。曲名・お気に入り・練習状況で探せます。音のある区間をすべてクリアすると習得済みになります。

- 「おまかせ」では、お手本を聴き、片手ずつ音を確かめてから両手で合わせます。「手動」では練習する手や速度を自分で選べます。
- 五線譜、縦ロール、鍵盤に指番号の候補を表示します。「練習の設定」で表示を切り替えられます。指使いは採点に含めません。
- 「楽譜を開く」で譜面だけに切り替えられます。演奏中は自動で譜面が進み、停止中は前後の段を確認できます。

## ホーム

- 日替わりの「今日のループ」で、試聴・お気に入り・「他のループ」での入れ替え(元に戻す付き)・MIDI を DAW へ書き出せます(`src/views/HomeView.tsx`、`src/views/home/todayLoop.ts`)。
- 「続きから」は、Voicing Loop・Chord Dojo・Bass Practice のうち最後にやった練習、無ければ最後に触った進行を開きます(`src/views/home/useHomeSummary.ts`)。
- 「最近入れた進行」では直近 3 件を試聴・Voicing Loop・進行を開く操作ができ、「自分の引き出し」の「よく開く」では今週よく開いた順に進行を開けます(`src/views/HomeView.tsx`)。
- 「練習」の各行には、直近の練習の様子(今日の回数や前回やった日)とこの 7 日の印が出て、押すとその練習へ移ります(`src/views/HomeView.tsx`、`src/views/home/practiceWeek.ts`)。
- 「キーで聴く」は 12 キーの車輪からキーを選び、そのキーの進行を試聴し、多い時は残りを Vault で見られます(`src/views/HomeView.tsx`、`src/views/home/homeKeys.ts`)。
- まだ 1 件も無い時は、MIDI・コード譜のテキスト・サンプル進行 3 件の案内が出ます(`src/components/FirstCaptureGuide.tsx`)。
- 主なファイル: `src/views/HomeView.tsx`、`src/views/home/useHomeSummary.ts`、`src/views/home/todayLoop.ts`、`src/views/home/homeKeys.ts`

## 取り込む(MIDI・テキスト・鍵盤で入れる)

- MIDI は最初の画面に落とすか「ファイルを選ぶ」から読み込み、「取り込み前の確認」でパートの表示・消音・ソロ・役割と、「線で分ける」、和音の読み方(分けない/アプリに任せる)を決めて「解析する ▶」を押します(`src/views/CaptureView.tsx`、`src/components/pre-analysis/PreAnalysisWorkspace.tsx`)。解析の前の画面は「キャンセル」で最初の画面に戻れます。
- 解析後は進行エディタと同じ画面で、コード名・音・カードの区切りを直し、新しい曲として Vault に保存するか、今ある曲に足せます(`src/views/CaptureView.tsx`、`src/components/correction-workspace/CorrectionWorkspace.tsx`)。パートの表示・線・解析の結果は、ほかの画面へ移って取り込むに戻っても残ります(`src/views/capture/captureSessionStore.ts`)。
- 解析の後の「曲 / 共通」は、取り込む時は曲の BPM を表示するだけで、変える時は共通の BPM を使います(Vault の進行の画面では曲の BPM も変えられます)。保存の欄の「元のベースラインも保存する」は「詳しい設定」に畳んであり、閉じていても入っている時は「ベースラインも保存」の印が出ます。「おすすめの範囲」も Vault のフォルダと同じように開け閉めできます(`src/components/correction-workspace/WorkspaceSaveForm.tsx`、`src/components/correction-workspace/FoldDrawer.tsx`)。
- 再生では、コードをカードの終わり(次のコードの頭)まで鳴らします。Vault・ホーム・Voicing Loop の一覧の小さなロールは、次のコードにも残る音をつないで描きます(`src/domain/correction/songPlayback.ts`、`src/audio/chordPreview.ts`、`src/views/home/LoopRoll.tsx`)。画面の説明のチップは、最初の 1 回だけ 0.5 秒待って出て、続けて見る時はすぐ出ます(ボタンを押している間と、MIDI の鍵盤を弾いた直後は出ません)。
- ヘッダーの「テキスト」に切り替えると、コード譜を書くか貼り付けられます。`|` で小節を分け、カンマやダッシュでも区切れ、`.` は前のコードのくり返し、歌詞の行は読み飛ばします(`src/components/capture/TextUnifiedWorkspace.tsx`、`src/components/capture/TextProgressionCapturePanel.tsx`)。
- キーは、コードごとの「そのキーへの収まり」を段階で点にし、コードの長さ・始まりと終わり・ドミナントから主音への動き・主音の長さを足して、24 通り(12 キー×長短)から自動で選びます。僅差の時は「自動: 未確定」になり、手で選べます。12 小節ブルースは、ドミナントの並びから主音を読みます(`src/domain/importKeyResolution.ts`)。
- 「鍵盤で入れる」を ON にすると、Live MIDI の鍵盤で弾いた和音が入力に足されます。長さ(1 小節・2 拍・1 拍)・休符・1 つ戻すから選べます(`src/components/capture/TextUnifiedWorkspace.tsx`、`src/components/capture/KeyboardEntryBand.tsx`)。
- テキストのカードは、選んだカードの音を基本・シェル・ルートレス A/B・シェル+上の三和音・4 度積みと、テンションを足す・広げる・転回で直せます。直す範囲はこのカード・同じコード・ぜんぶから選べます(`src/components/capture/TextCardDock.tsx`)。
- 名前・キー・BPM・拍子を決めて「Vaultに保存」を押すと、続けて Voicing Loop で練習するか、進行エディタで開けます(`src/components/capture/TextCaptureFields.tsx`、`src/views/CaptureView.tsx`)。
- 主なファイル: `src/views/CaptureView.tsx`、`src/views/capture/CaptureEntry.tsx`、`src/components/capture/TextProgressionCapturePanel.tsx`、`src/components/pre-analysis/PreAnalysisWorkspace.tsx`、`src/components/correction-workspace/CorrectionWorkspace.tsx`

## 進行エディタ

- Vault の進行を開くと、題名・お気に入り・コードのコピー・MIDI を DAW へ・タグ・メモ・キー/拍子/小節数/取り込み元/保存日が上の帯に並びます(`src/views/ProgressionWorkspacePage.tsx`)。
- 「確かめる」と「音を直す」の 2 つのモードがあります。音を直すでは、空いた所をクリックして足す、右クリックやなぞりで外す、上下ドラッグで高さを変える、Ctrl+ドラッグで範囲を選ぶ、Delete で消す、R で戻す、Ctrl+Z で元に戻す、ができます(`src/components/correction-workspace/CorrectionWorkspace.tsx`)。
- カードは ←→ で前後へ移り、1〜9 でコード名の候補(先頭は開始時のコード)、N で音を直す、M で次とつなぐ、S で分ける、Delete で消す、右クリックでメニュー(つなぐ・消す・保存する範囲)を開けます(`src/components/correction-workspace/CorrectionWorkspace.tsx`、`src/components/correction-workspace/CardContextMenu.tsx`)。
- 要確認の所を `[` `]` で前後にたどれ、A/B で元の音と直した音を聴き比べ、Space で再生・停止、Home で先頭へ移れます(`src/components/correction-workspace/CorrectionWorkspace.tsx`)。
- 保存は「上書き保存」のほか「別の版として保存」(全部/選んだ範囲)があり、編集したまま移ろうとすると保存するか捨てるかを確認します。保存フッターは未保存件数・「このカードを元に戻す」・「上書き保存」の 2 行です(`src/components/correction-workspace/WorkspaceSaveForm.tsx`、`src/views/ProgressionWorkspacePage.tsx`、`src/App.tsx`)。
- MIDI 取り込みの保存は、フォームの名前をそのまま使う 1 クリックです(別の保存ポップオーバーはありません)。読み込み・解析中は起動画面と同じ読み込み表示でメイン領域を覆い、既存の解析結果・未保存の編集・Undo 履歴は新しい結果ができるまで背面に保持します(`src/views/CaptureView.tsx`、`src/views/capture/useCaptureIntake.ts`)。
- 右上の小さなゴミ箱から、確認のうえこの進行を削除できます。削除直後は右下の「元に戻す」で戻せます(`src/views/ProgressionWorkspacePage.tsx`)。
- 主なファイル: `src/views/ProgressionWorkspacePage.tsx`、`src/views/ProgressionDetailView.tsx`、`src/components/correction-workspace/CorrectionWorkspace.tsx`、`src/components/correction-workspace/WorkspaceSaveForm.tsx`

## Deck（Vault）

- 検索はコード名と度数(2-5-1、ii-V-I など)ででき、`/` で検索欄に移れます(`src/views/VaultView.tsx`、`src/views/vault/vaultLibrary.ts`、`src/views/vault/useVaultKeyboardSelection.ts`)。
- 「絞り込み」から24キーを選べます。お気に入り・取り込み元(MIDI/テキスト/Live MIDI)・長さ・タグの絞り込み、新しい順/名前順/長さ順/最近練習した順の並べ替えがあります(`src/views/VaultView.tsx`、`src/views/vault/vaultLibrary.ts`)。
- 「選ぶと鳴らす」を ON にすると、行を選ぶたびにその進行が鳴ります。↑↓ で選び、Space で試聴、Enter で開き、C でコードをコピー、S でお気に入りを切り替えます(`src/views/VaultView.tsx`、`src/views/vault/useVaultKeyboardSelection.ts`)。
- 行を選ぶと右にコード・タグ・メモ・同じ動きの進行(キー違い)が出て、試聴・コードのコピー・「開いて編集」・MIDI を DAW へドラッグ・Voicing Loop/Chord Dojo への受け渡しができます。使える進行では Bass Practice へも渡せます(`src/views/VaultView.tsx`)。
- 進行のない曲は一覧に出ません。Vault は進行だけを並べます(`src/views/VaultView.tsx`)。
- 空の時は MIDI・テキスト・サンプル進行 3 件の案内が出ます(`src/components/FirstCaptureGuide.tsx`)。
- 主なファイル: `src/views/VaultView.tsx`、`src/views/vault/vaultLibrary.ts`、`src/views/vault/useVaultLibraryFilters.ts`

## Voicing Loop

- 最初は「練習する進行」の一覧です。前回の記録があれば上に「続きから」が出て、すべて/お気に入り/最近使ったの絞り込みと、タイトル・コード・キーの検索ができます(`src/views/voicing-loop/VoicingLoopPicker.tsx`)。
- 行を選ぶと右にキー・BPM・小節数・コード・保存日などが出て、Space で試聴、選んだ行をもう一度押すか Enter で練習を始めます(`src/views/voicing-loop/VoicingLoopPicker.tsx`)。
- 練習画面では鍵盤を大きく表示します。「音の出どころ」の右にボイシングの設定があり、「次の動き」を開くと次のコードへの指の移動を確認できます。
- 練習では音の出どころを保存した音・元MIDI・カスタム・自動生成から選び、自動生成では「形 ▼」で基本・シェル・ルートレス A/B・シェル+上の三和音・4 度積み・トップライン(「なめらかにつなぐ」自動適用)、部品でテンションを足す・広げるを付けられます。「この進行を元の音に」でカードをまとめて切り替えられます(`src/views/ProgressionVoicingPracticeView.tsx`、`src/views/voicing-loop/ShapeMenu.tsx`)。
- 「覚える」(押さえ方を表示)と「思い出す」(コード名だけ)を切り替えられ、おすすめ運指の表示・手での編集・保存・おすすめに戻すができます(`src/views/ProgressionVoicingPracticeView.tsx`)。
- 進行の帯ではカードを押してその場へ移り、右クリックで区間 A/B を付けてその区間だけを繰り返せます。全体図・追従・8/12/16 の表示倍率も使えます(`src/views/ProgressionVoicingPracticeView.tsx`)。
- 再生は開始・一時停止・最初から・停止、キー移調・オクターブ ±2・カウントイン・お手本の音を設定できます。MIDI 鍵盤をつなぐと「弾き合わせ」が使え、コード一致/押さえ方どおりの 2 通りで合っている音と達成を出します(`src/views/ProgressionVoicingPracticeView.tsx`、`src/views/voicing-loop/usePlayAlong.ts`)。
- 主なファイル: `src/views/ProgressionVoicingPracticeView.tsx`、`src/views/voicing-loop/VoicingLoopPicker.tsx`、`src/views/voicing-loop/ShapeMenu.tsx`、`src/views/voicing-loop/usePlayAlong.ts`

## Chord Dojo

- ホームから定番の進行、2-5-1 Master、耳で弾く、ボイシングドリル、ガイド練習、和声ラボを開けます。「登録した音」は「自分の進行」にあります。
- 5度圏・10トライアドは各12キー、24調ループは全24調をその日中にクリアすると、ホームのジャケットに印が付きます。「進み具合」には今日の件数と累計を表示します。
- クイック練習の「コード即応」「譜読み」は出題設定から時間と内容を選べます。「出題時にコードを鳴らす」はコード即応専用で、初期設定はオフです。
- 2-5-1 Master は「まわす / つかむ / ためす」の 3 タブ構成で、共通トランスポート・大きめ鍵盤・大譜表を見ながら Form A〜D × 12 キーを反復できます(`src/views/chord-dojo/Master251View.tsx`)。
- 和声ラボは 4 トラック・19 ユニット・64 小課題を、① 見本で弾く → ② 見本なしで弾く → ③ 別のキーで弾く → ④ 翌日のテスト の 4 段階で進めます。合否は声部の動きだけで決まり、外しは 2 回まで。同じ日の ② ③ を終えると翌日のテストと腕試しの待ちに入り、段階の行から ② ③ ④ へ直接移れます。形・小課題のボタンには今日の分を終えた印が付き、ユニットごとの今日の進みが出ます。5 度圏ウォームアップは共通ステージで日課として回せます(`src/views/chord-dojo/harmony-lab/HarmonyLabView.tsx`)。
- 10トライアドウォームアップは両手・アルペジオ・2往復（120入力）で始まります。1往復（60入力）にも切り替えられます。C の両手は左手 C2〜C3、右手 C4〜C5 が基準です。アルペジオは最初の主音2つで位置が決まり、鍵盤とお手本もその位置に合わせます。片手では左手 C3〜C4、右手 C4〜C5 から始めます。和音押しは両手で8音を同時に押し、10入力で1周です。
- 進行の練習は「① 見て弾く → ② 覚えて弾く → ③ テンポで弾く」の順で、鍵盤の図・運指・コードごとのカードを見ながら弾きます(`src/views/chord-dojo/ChordDojoView.tsx`、`src/components/practice/PracticeKeyboard.tsx`)。
- MIDI 鍵盤をつなぐと弾いた音で自動判定し、つないでいない時は「答えを見る」から「弾けた/まだ」で自分で判定します(`src/views/chord-dojo/ChordDojoView.tsx`)。
- ③ はテンポで通し、コードごとの合否と「x/y 合いました」を出します(`src/views/chord-dojo/ChordDojoView.tsx`)。
- 今日の練習を終えると「今日、自分の語彙に増えたもの」と記録が出ます。ホームの「コードの型」では 12 キーの達成を格子で見られます(`src/views/chord-dojo/ChordDojoView.tsx`、`src/views/chord-dojo/DojoHome.tsx`、`src/views/chord-dojo/DojoKeyGrid.tsx`)。
- ガイド練習は Lv1〜Lv8 と総合の 9 段で、見本を見て弾きながら順に進みます(`src/views/chord-dojo/GuidedCourseView.tsx`、`src/views/chord-dojo/DojoHome.tsx`)。
- 「耳で弾く」はレベル 1〜5 の問題を聴いて鍵盤で当て、成績と記録を見られます(`src/views/ear-practice/EarPracticeView.tsx`)。
- 主なファイル: `src/views/chord-dojo/ChordDojoView.tsx`、`src/views/chord-dojo/DojoHome.tsx`、`src/views/chord-dojo/GuidedCourseView.tsx`、`src/views/chord-dojo/harmony-lab/HarmonyLabView.tsx`、`src/views/ear-practice/EarPracticeView.tsx`

## Custom Drill

- 左のメニューの Custom Drill から開きます。AI(ChatGPT・Claude・Gemini)に練習を書かせて取り込みます(`src/views/custom-drill/CustomDrillView.tsx`)。
- 「＋ 新しく作る」では、種類(バッキング・単音ライン・コード進行)と長さ(ランダム・4・8・12・16 小節)とテーマを決め、「プロンプトをコピー」を押して AI に貼り、返事を 3 に貼ります。書式の誤りは「読み取れない所」として出て、直しの依頼をコピーできます(`src/views/custom-drill/DrillCreateScreen.tsx`、`src/domain/customDrill/prompt.ts`)。
- コード進行は、AI に書かせた押さえ方(`{ }` でコードごとの音)を「テキスト取り込みで開く」から取り込みの画面に渡し、Vault に保存できます(`src/domain/customDrill/chart.ts`、`src/domain/customDrill/intake.ts`)。
- お手本を最後まで 1 回聴くと保存でき、5 つの段階で練習します。バッキングは 聴く・型だけ弾く・ゆっくり弾く・目標テンポで弾く・クリックなしで弾く、単音ラインは 聴く・自分のペースで弾く・ゆっくり弾く・目標テンポで弾く・別のキーで弾く の順で、2 周続けて合格すると次へ進みます。見本の練習 3 つが最初から入っています(`src/views/custom-drill/DrillStageScreen.tsx`、`src/views/custom-drill/drillLabels.ts`、`src/domain/customDrill/progress.ts`、`src/domain/customDrill/samples.ts`)。
- 1 周ごとに、タイミングのずれ・音の合い方・崩れた小節・マスごとの偏りが出ます。不合格の時は、崩れた 1 小節だけを回す弱点ループが使えます。クリアの翌日以降は「翌日に確かめる」が出て、5 段階目をもう 1 周して定着を確かめられます(`src/domain/customDrill/result.ts`、`src/domain/customDrill/weakLoop.ts`、`src/domain/customDrill/progress.ts`)。
- 練習中の進行は「Vault の進行に差し替える」で入れ替えられます(記録は残りません)。「タイミング合わせ」で、鍵盤の遅れを測って判定をそろえられます(`src/domain/customDrill/vaultChart.ts`、`src/views/custom-drill/DrillCalibrateScreen.tsx`)。
- 一覧は、状態(すべて・未着手・進行中・クリア)と種類(全部の種類・バッキング・単音ライン)で絞り込み、並び順(最後に弾いた順・作った順・名前順・進み具合順)を選べます。並び順は `loop-vault:custom-drill-sort:v1` に覚えます(`src/views/custom-drill/DrillListScreen.tsx`)。
- 記録は `custom-drill-v1.json`(Tauri では AppData、ブラウザでは `loop-vault:custom-drill-v1:data`)に、Vault やほかの練習とは別に持ちます(`src/domain/customDrill/records.ts`)。
- 主なファイル: `src/views/custom-drill/CustomDrillView.tsx`、`src/views/custom-drill/DrillStageScreen.tsx`、`src/views/custom-drill/DrillCreateScreen.tsx`、`src/domain/customDrill/validate.ts`、`src/domain/customDrill/judge.ts`

## Bass Practice

- 最初に 5 つの練習(度数・リズム・ルートの動き・コード進行のベース・MIDI のベースライン)から選びます。カードにはこの 7 日の印と最後に弾いた日が出ます(`src/features/bass-practice/ui/BassPracticeHome.tsx`)。
- 記録があれば「続きから」で最後にやった練習へ戻れます(`src/features/bass-practice/ui/BassPracticeHome.tsx`)。
- 楽器は 4 弦/5 弦、右利き/左利き、フレットの範囲(0〜7・0〜12・5〜17)を選べ、どの練習にも同じ設定が使われます(`src/features/bass-practice/ui/BassPracticeHome.tsx`、`src/features/bass-practice/ui/BassPracticeModeView.tsx`)。
- 聴いてまねる練習は、聴いて歌う(任意)か思い出してからベースで弾きます。「録って弾く」で録った音を「お手本・自分・重ねて」で聴き比べ、度数・リズム・ルートの動きでは 1〜4 で自己評価し、度数は「別のキーで」も使えます(`src/features/bass-practice/ui/BassPracticeView.tsx`)。
- コード進行のベースとルートの動きは Vault の進行も使えます(`src/features/bass-practice/ui/BassPracticeHome.tsx`、`src/features/bass-practice/ui/BasslinePracticeView.tsx`、`src/features/bass-practice/ui/RootMotionPracticeView.tsx`)。
- MIDI のベースラインは MIDI のお手本と自分の録音を 1 音ずつ比べます。入力チャンネル(自動/左/右/モノラル)と「録音を残す」は入力チップから設定します(`src/features/bass-practice/ui/BassPracticeModeView.tsx`、`src/features/bass-practice/midi/LibraryView.tsx`)。
- 主なファイル: `src/features/bass-practice/ui/BassPracticeModeView.tsx`、`src/features/bass-practice/ui/BassPracticeHome.tsx`、`src/features/bass-practice/ui/BassPracticeView.tsx`、`src/features/bass-practice/ui/BasslinePracticeView.tsx`、`src/features/bass-practice/ui/RootMotionPracticeView.tsx`

## Live MIDI

- サイドバーの Live MIDI、取り込むの「鍵盤で弾いて拾う」、上部の MIDI パネルの「Live MIDI（ミニ表示）を開く」から開きます(`src/components/AppShell.tsx`、`src/components/MidiConnectionPanel.tsx`、`src/views/capture/CaptureEntry.tsx`)。
- デスクトップ版では小さい別窓が開き、ほかのアプリの上に出すかを設定で選べます。ブラウザで動かした時は同じ内容が画面右下の小窓で開きます(`src/App.tsx`、`src/liveMidi/miniWindowController.ts`)。
- 窓には MIDI 機器の選択・探し直し、押している鍵(88 鍵)、押さえている音とベース音、コード名(確定/仮判定)が出ます(`src/components/LiveMidiMiniMode.tsx`、`src/components/LiveMidiKeyStrip.tsx`)。
- 弾いたコードは直近 9 個の並びとして残り、まとめて消せます(`src/components/LiveMidiMiniMode.tsx`)。
- 「保存」を押すと、残す範囲(すべて・最後の 4・最後の 8、または始まりと終わりのコード)を選び、試聴してから新しい進行として名前を付けて Vault へ保存します。保存すると Vault へ移り、その進行が選ばれた状態になります(`src/components/LiveMidiImportDialog.tsx`、`src/App.tsx`)。
- 「履歴を破棄して終了」と「続けて弾く」も選べます(`src/components/LiveMidiImportDialog.tsx`)。
- 主なファイル: `src/components/LiveMidiMiniMode.tsx`、`src/components/LiveMidiKeyStrip.tsx`、`src/components/LiveMidiImportDialog.tsx`、`src/liveMidi/miniWindowController.ts`、`src/components/MidiConnectionPanel.tsx`

## 設定

- 左の一覧は「表示」「MIDI 入力」「データ」「このアプリについて」の 4 つです(`src/views/SettingsView.tsx`)。
- 表示では、コードカードに度数(I/ii/V など)を出すか、Windows の標準タイトルバーを使うかを変えられます(`src/views/SettingsView.tsx`、`src/components/shell/shellPreferences.ts`)。
- MIDI 入力では、使う機器、起動時に自動でつなぐか、接続テスト、Live MIDI の小窓を常に手前に出すか、Bass Practice の録音チャンネルを決められます(`src/components/LiveMidiSettingsSection.tsx`、`src/features/bass-practice/recording/ui/BassPracticeRecordingSettingsSection.tsx`)。
- データでは、保存先と進行/曲の数、フォルダを開く・パスをコピー、JSON の書き出し、読み込み(マージ/すべて置き換え)、自動バックアップからの復元ができます。以前保存した OpenAI の API キーがある時だけ、その削除もここに出ます(`src/views/SettingsView.tsx`)。
- このアプリについてでは、版・データ形式・使っているピアノ音源・ビルド情報を見られます(`src/views/SettingsView.tsx`、`src/buildInfo.ts`)。
- 主なファイル: `src/views/SettingsView.tsx`、`src/components/LiveMidiSettingsSection.tsx`、`src/features/bass-practice/recording/ui/BassPracticeRecordingSettingsSection.tsx`
