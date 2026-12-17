const KNOWN_ERRORS: Readonly<Record<string, string>> = {
  // P23-17 V15: the messages the MIDI import shows, in Japanese.
  "MIDI contains no note events.": "この MIDI には音が入っていません。",
  "The selected file exceeds HarmoDeck's safe import limits.": "ファイルが大きすぎるため、読み込めません。",
  "MIDI could not be read.": "MIDI を読み込めませんでした。",
};

/** The reason, in Japanese. Messages that are already Japanese pass through unchanged. */
export function captureEntryErrorText(error: string | undefined): string {
  const text = error?.trim() ?? "";
  if (text === "") return "MIDI ファイルを読み込めませんでした。";
  const known = KNOWN_ERRORS[text];
  if (known) return known;
  // Anything with a non-ASCII character was written for the user already.
  if (/[\u0080-\uffff]/.test(text)) return text;
  return "MIDI として読めないファイルでした。別のファイルで試してください。";
}
