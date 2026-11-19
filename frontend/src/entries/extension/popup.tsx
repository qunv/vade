import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createExtensionPlatformInfo } from "../../platform/extension";
import { PreviewBadge } from "../../ui/PreviewBadge";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <StrictMode>
    <PreviewBadge info={createExtensionPlatformInfo()} />
  </StrictMode>,
);
