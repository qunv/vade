import type { ReactNode } from "react";
import { Card } from "../components/Card";
import { FlightScenery, Spacecraft } from "./FlightScenery";
import { GameFrame } from "./GameFrame";
import styles from "./Game.module.css";
import { trainingWave } from "./training-wave";

export function LaunchMenu({ children }: { children: ReactNode }) {
  const example = trainingWave[0];
  return (
    <GameFrame>
      <Card className={styles.launch} padded={false}>
        <div className={styles.launchCopy}>{children}</div>
        <div className={styles.preview} aria-hidden="true">
          <FlightScenery preview />
          <div className={styles.previewShip}>
            <Spacecraft />
          </div>
          <div className={styles.previewTarget}>
            <Spacecraft enemy />
          </div>
          {example && (
            <div className={styles.previewCue}>
              <span>{example.prompt}</span>
              <span className={styles.previewWord}>
                <mark>{example.term[0]}</mark>
                {example.term.slice(1)}
              </span>
            </div>
          )}
        </div>
      </Card>
    </GameFrame>
  );
}
