import { usePlatform } from "./PlatformContext";
import styles from "./AppShell.module.css";

// P0 placeholder: proves React, CSS Modules and the platform port work in both builds.
export function AppShell() {
  const platform = usePlatform();
  return (
    <main className={styles.shell}>
      <h1 className={styles.title}>Vade</h1>
      <p className={styles.meta}>
        {platform.kind} · v{platform.version}
      </p>
    </main>
  );
}
