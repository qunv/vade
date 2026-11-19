import type { HTMLAttributes } from "react";
import styles from "./Card.module.css";

export function Card({ className, padded = true, ...rest }: HTMLAttributes<HTMLElement> & { padded?: boolean }) {
  return <section {...rest} className={[styles.card, padded ? styles.padded : "", className ?? ""].join(" ")} />;
}
