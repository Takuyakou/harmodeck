/** UI preference only. The Vault file, device settings and musical hand colors keep their own contracts. */
export const APP_SKIN_KEY = "loop-vault:app-skin:v1";
export const APP_SKINS = [
  { value: "moss", label: "若葉" },
  { value: "mono", label: "白墨" },
  { value: "rose", label: "薄紅" },
  { value: "paper", label: "生成り" },
] as const;

export type AppSkin = typeof APP_SKINS[number]["value"];

type SkinStorage = Pick<Storage, "getItem" | "setItem">;

export function parseAppSkin(raw: unknown): AppSkin {
  return APP_SKINS.find(skin => skin.value === raw)?.value ?? "moss";
}

export function loadAppSkin(storage?: SkinStorage): AppSkin {
  try {
    return parseAppSkin((storage ?? window.localStorage).getItem(APP_SKIN_KEY));
  } catch {
    return "moss";
  }
}

export function setAppSkin(skin: AppSkin, host = document.documentElement, storage?: SkinStorage): void {
  host.dataset.appSkin = skin;
  try {
    (storage ?? window.localStorage).setItem(APP_SKIN_KEY, skin);
  } catch {
    // The choice applies to the current window even when preference storage is disabled.
  }
}

/** Run before React so the app and the separate Live MIDI window do not flash their previous color. */
export function installAppSkin(target: Window): () => void {
  const host = target.document.documentElement;
  try {
    host.dataset.appSkin = loadAppSkin(target.localStorage);
  } catch {
    host.dataset.appSkin = "moss";
  }
  const sync = (event: StorageEvent) => {
    if (event.key === APP_SKIN_KEY || event.key === null) host.dataset.appSkin = parseAppSkin(event.newValue);
  };
  target.addEventListener("storage", sync);
  return () => target.removeEventListener("storage", sync);
}
