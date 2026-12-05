import { CHORD_SPELLING_HINT, type DrillIssue } from "./chart";
import { DRILL_RULES } from "./rules";
import type { DrillKind } from "./types";

export interface PromptVaultChart {
  readonly title: string;
  readonly key?: string;
  readonly timeSignature: "4/4" | "3/4";
  readonly chart: string;
}

const COMMON_HEAD = [
  "あなたは鍵盤（ピアノ）の練習を作る先生です。下の「テーマ」に合う練習を 1 つ、決まった形式の JSON で書いてください。",
  "この JSON は練習アプリがそのまま読み込みます。形式から外れると読み込めません。",
].join("\n");

const COMMON_RULES = [
  "# 守ること",
  "- 返事は JSON を 1 つだけ。```json で囲んで構いません。前後の説明は要りません。",
  "- JSON の中にコメント（// や /* */）を書かないでください。",
  "- 段取り（何周するか）・合格の条件・MIDI の番号・ミリ秒・Tick は書かないでください。アプリが決めます。",
  "- title・goal・focus は日本語で、短く具体的に。",
  `- コードは次の書き方だけを使ってください: ${CHORD_SPELLING_HINT}（C の所に好きな音名。分数コードは C/E）。`,
  "- chart は小節を | で区切って 1 行で書きます。1 小節に 2 つのコードは「| Dm7 G7 |」（拍を等分）、3 つは「| Dm7 G7 C |」（4 拍子なら 2・1・1 拍）。ほかの長さは = でのばします（「| Dm7 G7 = C |」は 1・2・1 拍）。",
].join("\n");

const BASE_FIELDS = [
  "- \"schemaVersion\": 1（必ず 1）",
  "- \"title\": 練習の名前（60 文字まで）",
  "- \"goal\": 何ができるようになるか（1 行、120 文字まで）",
  "- \"focus\": 弾いている間に意識する所（1 行、120 文字まで）",
  "- \"tags\": 任意。短い言葉を 6 個まで",
  "- \"key\": \"C\" \"Eb\" \"F#\" のように。短調は \"Am\" のように m を付ける",
  "- \"timeSignature\": \"4/4\" か \"3/4\"",
  `- "bpm": 目標のテンポ（${DRILL_RULES.minBpm}〜${DRILL_RULES.maxBpm} の整数。16分なら 150 まで）`,
  "- \"slotsPerBeat\": 1 拍のマスの数。2 = 8分、3 = 3連、4 = 16分",
  `- "swing": 任意。0〜${DRILL_RULES.maxSwing}。裏のマスを後ろへずらす割合（0.14 で軽く、0.3 でしっかり跳ねる）。slotsPerBeat が 3 の時は書かない`,
  `- "chart": コード進行（${DRILL_RULES.minBars}〜${DRILL_RULES.maxBars} 小節）`,
].join("\n");

const COMPING = {
  name: "バッキング（リズム）",
  fields: [
    "- \"kind\": \"comping\"",
    "- \"voicings\": 右手の押さえ方（必ず書く）。chart のコード 1 つにつき 1 つ、出てくる順に（1 小節に 2 つのコードがあれば 2 つ）",
    "  - 音名を低い順に空白で区切る（例 \"C4 E4 F4 A4\"）。2〜6 音。C3〜C6 の間。左手のベース（ルートや分数コードの分母）は書かない（pattern の B / 5 で弾く）",
    "  - そのコードの 3度と 7度（7th が無いコードは 3度）を必ず入れる。テンション（9・11・13 など）はテーマのジャンルに合わせて足す",
    "  - 前のコードから、なるべく少ない動きでつなぐ（共通の音は残し、ほかは近い音へ）。いちばん上の音の流れが歌うように",
    "- \"pattern\": { \"rh\": [型], \"lh\": [型] }",
    "  - 型は 1 小節分のリズムを 1 文字 1 マスで書いた文字列。1 個か 2 個（2 個なら 1 小節目・2 小節目で交互に使う）",
    "  - 型の長さ = 拍の数 × slotsPerBeat（4/4 の 16分なら 16 文字、4/4 の 8分なら 8 文字、4/4 の 3連なら 12 文字）",
    "  - 見やすくするための空白と | は数えません（\"X..X|..X.|..X.|.X..\" は 16 マス）",
    "  - 右手（rh）の記号: X = 和音を打つ、> = 強く打つ、P = 次のコードを先取りして打つ（アンティシペーション）、~ = 前の音を伸ばす、. = 休み",
    "  - 左手（lh）の記号: B = ベース（ルート。分数コードは分母）、5 = 5度の音、~ = 伸ばす、. = 休み",
    "  - lh は任意。書くなら rh と同じ個数",
    "  - 型は進行の全部の小節に繰り返して当てます。小節ごとに違うリズムは書けません",
  ].join("\n"),
  example: {
    schemaVersion: 1, kind: "comping", title: "ネオソウル 16分裏の食い",
    goal: "2拍目裏と4拍目裏の食いを、左手のベースと分けて安定して弾く", focus: "右手の裏は軽く。左手の1拍目と3拍目を土台にする",
    tags: ["neosoul", "16th"], key: "C", timeSignature: "4/4", bpm: 82, slotsPerBeat: 4, swing: 0.14,
    chart: "| Dm9 | G13 | Cmaj9 | A7b13 |", voicings: ["C4 E4 F4 A4", "B3 E4 F4 A4", "B3 D4 E4 G4", "C#4 F4 G4 B4"],
    pattern: { rh: ["X..X|..X.|..X.|.X..", "X..X|..X.|..>.|X..."], lh: ["B...|....|B...|....", "B...|....|B...|...."] },
  },
};

const SEQUENCE = {
  name: "単音ライン（リック・アルペジオ・スケール）",
  fields: [
    "- \"kind\": \"sequence\"",
    "- \"hand\": \"rh\" か \"lh\"（弾く手）",
    "- \"lines\": 1 小節 1 個の文字列。個数 = chart の小節の数",
    "  - 1 小節は空白で区切った並び。1 つ = 1 マス。個数 = 拍の数 × slotsPerBeat",
    "  - 音名は F4・F#4・Bb4 の形（C4 が真ん中のド。A0〜C8）。~ = 前の音を伸ばす、. = 休み",
    "  - コードの音とキーの音を中心に。経過音は使って構いません",
  ].join("\n"),
  example: {
    schemaVersion: 1, kind: "sequence", title: "II-V-I 3度への囲い込み",
    goal: "各コードの3度へ、半音の上下から着地する8分のラインを弾く", focus: "小節の頭（F→B→E）が3度。直前の2音で挟む",
    key: "C", timeSignature: "4/4", bpm: 96, slotsPerBeat: 2, swing: 0.22, chart: "| Dm7 | G7 | Cmaj7 |", hand: "rh",
    lines: ["F4 A4 C5 D5 E5 D5 C5 Bb4", "B4 A4 G4 F4 D4 G4 F4 D#4", "E4 ~ G4 ~ B4 ~ . ."],
  },
};

const PROGRESSION = {
  name: "コード進行",
  fields: [
    "- \"schemaVersion\": 1",
    "- \"kind\": \"progression\"",
    "- \"title\": 進行の名前（60 文字まで）",
    "- \"key\": \"C\" \"Eb\" \"Am\" のように",
    "- \"timeSignature\": \"4/4\" か \"3/4\"",
    `- "bpm": ${DRILL_RULES.minBpm}〜${DRILL_RULES.maxBpm} の整数`,
    "- \"chart\": コード進行（64 小節まで。複数行に分けて構いません）。コードごとに、コード名のすぐ後に { } で押さえ方を必ず書く。左手のベースも含めて低い順に音名で 3〜6 音（例 Fmaj9{F2 C3 A3 E4 G4}）。一番低い音はそのコードのベース（分数コードなら / の後の音）。C2〜C6 の間。3 度と 7 度を入れる。テンションはジャンルに合わせる。前のコードからの動きを小さく、一番上の音が歌うように",
    "- \"memo\": 任意。この進行の狙いと聴き所（400 文字まで）",
  ].join("\n"),
  example: {
    schemaVersion: 1, kind: "progression", title: "Fm9 を軸にした転調",
    key: "C", timeSignature: "4/4", bpm: 84, chart: "| Fmaj9{F2 C3 A3 E4 G4} | Fm9{F2 C3 Ab3 Eb4 G4} | Ebmaj9{Eb2 Bb2 G3 D4 F4} | Ab13{Ab2 Gb3 C4 F4} |\n| Dbmaj9{Db2 Ab2 F3 C4 Eb4} | Gm7b5{G2 F3 Bb3 Db4} C7b9{C2 Bb2 E3 Db4} | Fm9{F2 C3 Ab3 Eb4 G4} | Fm9{F2 Eb3 Ab3 C4 G4} |",
    memo: "Fmaj9→Fm9 で A が Ab に半音下がる所が聴き所。Fm9 を軸に C から Eb へ移る",
  },
};

const KINDS = { comping: COMPING, sequence: SEQUENCE, progression: PROGRESSION } as const;

/** The text copied by 「プロンプトをコピー」 (requirements §5.1). */
export function buildCreatePrompt(kind: DrillKind | "progression", theme: string, vault?: PromptVaultChart, options: { readonly bars?: number } = {}): string {
  const spec = KINDS[kind];
  const parts = [
    COMMON_HEAD,
    `# 作る物\n${spec.name}`,
    `# テーマ\n${theme.trim() || "（おまかせ。中級者に役立つ物）"}`,
  ];
  // V420-UI-1: the length chosen on the create screen (a Vault chart keeps its own length).
  if (options.bars !== undefined && !vault) parts.push(`# 長さ\nchart は ${options.bars} 小節にしてください。`);
  if (vault) {
    parts.push([
      "# 使う進行（この進行をそのまま chart に入れてください。リズムの型だけを考えてください）",
      `- 曲: ${vault.title}`,
      ...(vault.key ? [`- key: ${vault.key}`] : []),
      `- timeSignature: ${vault.timeSignature}`,
      `- chart: ${vault.chart}`,
    ].join("\n"));
  }
  parts.push(COMMON_RULES);
  parts.push(`# 項目\n${kind === "progression" ? "" : `${BASE_FIELDS}\n`}${spec.fields}`);
  parts.push(`# 例（形の見本。中身はテーマに合わせて作ってください）\n\`\`\`json\n${JSON.stringify(spec.example, null, 2)}\n\`\`\``);
  return `${parts.join("\n\n")}\n`;
}

/** The text copied by 「直しの依頼をコピー」 (requirements §1.5). */
export function buildRepairRequest(kind: DrillKind | "progression", errors: readonly DrillIssue[], jsonText?: string): string {
  const parts = [
    "さっきの JSON は、練習アプリで読み込めませんでした。次の所を直して、直した JSON を 1 つだけ返してください（説明は要りません）。",
    `# 直す所\n${errors.map((issue) => `- ${issue.path}: ${issue.message}`).join("\n")}`,
    `# 形式の決まり（もう一度）\n${kind === "progression" ? "" : `${BASE_FIELDS}\n`}${KINDS[kind].fields}`,
  ];
  if (jsonText) parts.push(`# さっきの JSON\n\`\`\`json\n${jsonText}\n\`\`\``);
  return `${parts.join("\n\n")}\n`;
}
