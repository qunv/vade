// Ports are the only way core and ui reach platform capabilities.
// Implementations live in src/platform/web and src/platform/extension.

export type PlatformKind = "web" | "extension";

export interface Platform {
  readonly kind: PlatformKind;
  readonly version: string;
}
