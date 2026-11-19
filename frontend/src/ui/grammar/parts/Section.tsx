import type { ReactNode } from "react";
import styles from "../Grammar.module.css";

export function LessonSection({
  title,
  copy,
  className = "",
  children,
}: {
  title: string;
  copy?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${styles.lessonSection} ${className}`}>
      <header>
        <h3>{title}</h3>
        {copy ? <p>{copy}</p> : null}
      </header>
      {children}
    </section>
  );
}
