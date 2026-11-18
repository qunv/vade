import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, useState, type ReactNode } from "react";
import type { Platform } from "../core/ports";
import { PlatformContext } from "./PlatformContext";

export function Root({ platform, children }: { platform: Platform; children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <StrictMode>
      <PlatformContext value={platform}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </PlatformContext>
    </StrictMode>
  );
}
