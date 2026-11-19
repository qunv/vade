import { Icon, type IconName } from "../../components/Icon";
import styles from "../Grammar.module.css";
import type { ReactNode } from "react";

/** The extension's `.grammar-empty` block: icon, title, copy and optional actions. */
export function EmptyIcon({
  icon,
  title,
  copy,
  children,
}: {
  icon: IconName;
  title: string;
  copy: string;
  children?: ReactNode;
}) {
  return (
    <section className={styles.empty}>
      <Icon name={icon} size="lg" />
      <div>
        <strong>{title}</strong>
        <p>{copy}</p>
        {children}
      </div>
    </section>
  );
}
