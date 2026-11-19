import { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import styles from "../Reading.module.css";

// The endpoint does not stream backend stages: describe elapsed waiting rather
// than claiming a particular enrichment step is happening.
const PHASE_DELAYS_MS = [1300, 7000];

/** Loading state while the digest is built (it can take seconds). */
export function ReadingPrep() {
  const { t } = useI18n();
  const phases = [t("reading.prepLoading"), t("reading.prepWaiting"), t("reading.prepSlow")];
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    const timers = PHASE_DELAYS_MS.map((delay, index) => window.setTimeout(() => setPhase(index + 1), delay));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  return (
    <section className={styles.prep} role="status" aria-live="polite" aria-busy="true">
      <div className={styles.prepGrid}>
        <div className={styles.prepCopy}>
          <span className="eyebrow">{t("reading.eyebrow")}</span>
          <h1>{t("reading.prepTitle")}</h1>
          <p className={styles.prepLead}>{t("reading.prepCopy")}</p>
          <div className={styles.prepStatus}>
            <span className={styles.prepPulse} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <div>
              <strong>{phases[phase]}</strong>
              <small>{t("reading.prepNote")}</small>
            </div>
          </div>
        </div>
        <div className={styles.prepVisual} aria-hidden="true">
          <div className={`${styles.prepPaper} ${styles.paperBack}`}>
            <span />
            <span />
            <span />
          </div>
          <div className={`${styles.prepPaper} ${styles.paperMiddle}`}>
            <span />
            <span />
            <span />
          </div>
          <div className={`${styles.prepPaper} ${styles.paperFront}`}>
            <span className={styles.prepKicker} />
            <span className={`${styles.prepLine} ${styles.wide}`} />
            <span className={styles.prepLine} />
            <span className={`${styles.prepLine} ${styles.short}`} />
            <div className={styles.prepTags}>
              <i />
              <i />
              <i />
            </div>
            <span className={styles.prepScan} />
          </div>
        </div>
      </div>
    </section>
  );
}
