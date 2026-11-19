import type { ButtonHTMLAttributes, Ref } from "react";
import styles from "./Button.module.css";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "text";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  block?: boolean;
  /** While set, the button is disabled, announces busy and shows this label. */
  busyLabel?: string | null;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = "secondary",
  block = false,
  busyLabel = null,
  className,
  type = "button",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const busy = busyLabel !== null;
  const classes = [styles.button, styles[variant], block ? styles.block : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} type={type} className={classes} disabled={disabled || busy} aria-busy={busy || undefined}>
      {busy ? busyLabel : children}
    </button>
  );
}
