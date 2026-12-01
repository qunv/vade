import iconsUrl from "../assets/icons.svg";

export type IconName =
  | "home"
  | "reading"
  | "grammar"
  | "ipa"
  | "gamepad"
  | "maximize"
  | "minimize"
  | "pause"
  | "library"
  | "progress"
  | "review"
  | "settings"
  | "more-horizontal"
  | "logout"
  | "google"
  | "apple"
  | "info"
  | "sun"
  | "moon"
  | "monitor"
  | "check"
  | "volume"
  | "star"
  | "search"
  | "x"
  | "chevron-down"
  | "arrow-left"
  | "archive"
  | "plus"
  | "external"
  | "chevron-right";

export function Icon({ name, size }: { name: IconName; size?: "sm" | "lg" }) {
  return (
    <svg className={`ui-icon${size ? ` ${size}` : ""}`} aria-hidden="true" focusable="false">
      <use href={`${iconsUrl}#${name}`} />
    </svg>
  );
}
