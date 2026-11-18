import type { Platform } from "../../core/ports";

export function createWebPlatform(): Platform {
  return { kind: "web", version: __APP_VERSION__ };
}
