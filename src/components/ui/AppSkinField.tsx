import { useEffect, useState } from "react";
import { APP_SKIN_KEY, APP_SKINS, loadAppSkin, setAppSkin, type AppSkin } from "../shell/appSkin";
import { SegmentedControl } from "./controls";

export function AppSkinField() {
  const [skin, setSkin] = useState(loadAppSkin);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === APP_SKIN_KEY || event.key === null) setSkin(loadAppSkin());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  return <SegmentedControl label="配色" options={APP_SKINS} value={skin} size="compact"
    onChange={(next: AppSkin) => { setAppSkin(next); setSkin(next); }} />;
}
