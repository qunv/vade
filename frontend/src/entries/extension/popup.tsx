import { createRoot } from "react-dom/client";
import { createPopupPlatform } from "../../platform/extension/popup-platform";
import { createExtensionSettingsStore, loadExtensionSettings } from "../../platform/extension/settings";
import { PopupHostContext } from "../../ui/popup/host";
import { PopupApp } from "../../ui/popup/PopupApp";
import { Root } from "../../ui/Root";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

// Settings are read before the first render so the theme and language never flash.
const settings = createExtensionSettingsStore(await loadExtensionSettings());
const { platform, host } = createPopupPlatform({ settings });

createRoot(container).render(
  <Root platform={platform}>
    <PopupHostContext value={host}>
      <PopupApp />
    </PopupHostContext>
  </Root>,
);
