import type { ReactNode } from "react";
import { Card } from "../components/Card";
import { FlightScenery, Spacecraft } from "./FlightScenery";
import { MotionPicker, useGameMotion } from "./GameMotion";
import styles from "./Game.module.css";

export function LaunchMenu({ children }: { children: ReactNode }) {
  const motion = useGameMotion();
  return (
    <Card className={styles.launch} padded={false}>
      <div className={styles.launchCopy}>
        {children}
        <MotionPicker motion={motion} />
      </div>
      <div className={styles.preview} aria-hidden="true">
        <FlightScenery preview />
        <div className={styles.previewShip}>
          <Spacecraft />
        </div>
        <div className={styles.previewTarget}>
          <Spacecraft enemy />
        </div>
      </div>
    </Card>
  );
}
