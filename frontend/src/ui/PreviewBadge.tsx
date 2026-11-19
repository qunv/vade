import type { PlatformInfo } from "../core/ports";

/** P0 placeholder for the extension popup until the React extension lands (P5). */
export function PreviewBadge({ info }: { info: PlatformInfo }) {
  return (
    <main>
      <h1>Vade</h1>
      <p>
        {info.kind} · v{info.version}
      </p>
    </main>
  );
}
