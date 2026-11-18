import { createRoot } from "react-dom/client";
import { createExtensionPlatform } from "../../platform/extension";
import { AppShell } from "../../ui/AppShell";
import { Root } from "../../ui/Root";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <Root platform={createExtensionPlatform()}>
    <AppShell />
  </Root>,
);
