import { useId, useState } from "react";
import { finalRating, type GameItem, type GameResult } from "../../core/game/game";
import { Button } from "../components/Button";
import { useI18n } from "../i18n";
import styles from "./Game.module.css";

interface RowProps {
  item: GameItem;
  result: GameResult;
  onChange: (result: GameResult) => void;
  disabled: boolean;
}

export function MarginRow(props: RowProps) {
  return props.item.grading === "new" ? <NewWordRow {...props} /> : <ReviewRow {...props} />;
}

function NewWordRow({ item, result, onChange, disabled }: RowProps) {
  const { t } = useI18n();
  const meaningId = useId();
  const [revealed, setRevealed] = useState(result.meaningReview !== undefined);
  function rate(rating: 1 | 3) {
    const meaningReview =
      result.meaningReview?.rating === rating ? undefined : { rating, reviewedAt: new Date().toISOString() };
    onChange({ ...result, meaningReview });
  }
  return (
    <li className={styles.row}>
      <header>
        <strong>{item.term}</strong>
        <small>{t("status.new")}</small>
      </header>
      {!revealed && <p className={styles.ratingGuide}>{t("game.recallBeforeReveal")}</p>}
      <Button variant="text" aria-expanded={revealed} aria-controls={meaningId} onClick={() => setRevealed(!revealed)}>
        {t(revealed ? "game.hideMeaning" : "game.revealMeaning")}
      </Button>
      <div id={meaningId} hidden={!revealed}>
        <p>{item.meaning}</p>
        <p className={styles.ratingGuide}>{t("game.newRecall")}</p>
        <div className={styles.options} role="group" aria-label={t("game.meaningRating", { word: item.term })}>
          <Button disabled={disabled} aria-pressed={result.meaningReview?.rating === 1} onClick={() => rate(1)}>
            {t("game.meaningForgot")}
          </Button>
          <Button disabled={disabled} aria-pressed={result.meaningReview?.rating === 3} onClick={() => rate(3)}>
            {t("game.meaningRemembered")}
          </Button>
        </div>
      </div>
    </li>
  );
}

function ReviewRow({ item, result, onChange, disabled }: RowProps) {
  const { t } = useI18n();
  const [copy, setCopy] = useState("");
  const rate = finalRating(item, result);
  const slip = result.outcome === "slip" && !result.imeAffected && item.promptKind !== "intro";
  const missed = result.outcome === "escaped" || result.outcome === "revealed";
  const correct = result.outcome === "correct" || result.outcome === "assisted";
  const labels = {
    correct: "game.correct",
    assisted: "game.correct",
    revealed: "game.seen",
    escaped: "game.missed",
    slip: "game.slip",
  };
  const normalize = (answer: string) => answer.trim().normalize("NFKC").toLowerCase();
  return (
    <li className={styles.row}>
      <header>
        <strong>{item.term}</strong>
        <span>{item.meaning}</span>
      </header>
      <small>
        {t(result.imeAffected ? "game.ime" : labels[result.outcome])} ·{" "}
        {item.grading === "practice"
          ? t("game.practice")
          : rate
            ? t({ 1: "rating.again", 2: "rating.hard", 3: "rating.good" }[rate])
            : t("game.ungraded")}
      </small>
      {slip && (
        <div>
          <p>
            <code>{result.keys}</code> → <strong>{item.term}</strong>
          </p>
          <div className={styles.options}>
            {(
              [
                ["typo", "game.typo"],
                ["wrong-word", "game.wrong"],
                [undefined, "game.skip"],
              ] as const
            ).map(([override, label]) => (
              <label key={label}>
                <input
                  disabled={disabled}
                  name={item.id}
                  type="radio"
                  checked={result.override === override}
                  onChange={() => onChange({ ...result, override })}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </div>
      )}
      {correct && !result.imeAffected && item.grading === "fsrs-full" && (
        <div className={styles.options}>
          <label>
            <input
              type="checkbox"
              disabled={disabled}
              checked={result.override === "guessed"}
              onChange={(e) => onChange({ ...result, override: e.target.checked ? "guessed" : undefined })}
            />
            {t("game.guess")}
          </label>
        </div>
      )}
      {missed && (
        <label>
          {t("game.retype", { word: item.term })}
          <input
            type="text"
            value={copy}
            onChange={(e) => setCopy(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <small role="status">{normalize(copy) === normalize(item.term) ? t("game.retyped") : ""}</small>
        </label>
      )}
    </li>
  );
}
