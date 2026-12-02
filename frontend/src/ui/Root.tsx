import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useState, type ReactNode } from "react";
import type { Platform } from "../core/ports";
import { CaptureSync } from "./capture/useCaptureService";
import { AuthBootstrap } from "./auth";
import { ToastProvider } from "./components/Toast";
import { I18nProvider } from "./i18n";
import { PlatformContext } from "./PlatformContext";
import { ThemeSync } from "./theme";
import "./styles/tokens.css";
import "./styles/base.css";

export function Root({ platform, children }: { platform: Platform; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <StrictMode>
      <PlatformContext value={platform}>
        <QueryClientProvider client={queryClient}>
          <I18nProvider>
            <ThemeSync />
            <AuthBootstrap />
            {platform.kind === "web" ? <CaptureSync /> : null}
            <ToastProvider>{children}</ToastProvider>
          </I18nProvider>
        </QueryClientProvider>
      </PlatformContext>
    </StrictMode>
  );
}
