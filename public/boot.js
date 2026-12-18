// Classic script so the first paint uses the saved palette before the app bundle runs.
// Keep the read-only preference in sync with src/components/shell/appSkin.ts.
(() => {
  const params = new globalThis.URLSearchParams(globalThis.location.search);
  if (params.get("window") === "live-midi" || params.has("gallery")) return;
  const root = globalThis.document.documentElement;
  root.dataset.hdIntro = "";
  try {
    const skin = globalThis.localStorage.getItem("loop-vault:app-skin:v1");
    if (["moss", "mono", "rose", "paper"].includes(skin)) root.dataset.appSkin = skin;
  } catch {
    // The default palette also works without preference storage.
  }
})();
