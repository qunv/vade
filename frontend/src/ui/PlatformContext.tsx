import { createContext, use } from "react";
import type { Platform } from "../core/ports";

export const PlatformContext = createContext<Platform | null>(null);

export function usePlatform(): Platform {
  const platform = use(PlatformContext);
  if (!platform) throw new Error("usePlatform must be used inside <PlatformContext>");
  return platform;
}
