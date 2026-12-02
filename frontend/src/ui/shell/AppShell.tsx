import { useRef, type ReactNode } from "react";
import { NavLink, Outlet, ScrollRestoration, useLocation, useMatch } from "react-router";
import brandMarkUrl from "../assets/brand-mark.svg";
import { Icon, type IconName } from "../components/Icon";
import { useI18n } from "../i18n";
import styles from "./AppShell.module.css";

interface NavItem {
  to: string;
  icon: IconName;
  label: string;
  shortLabel?: string;
  subject?: string;
}

function ShellLink({
  item,
  className = "",
  onNavigate,
}: {
  item: NavItem;
  className?: string;
  onNavigate?: () => void;
}) {
  return (
    <NavLink to={item.to} className={`${styles.navLink} ${item.subject ?? ""} ${className}`} onClick={onNavigate}>
      <Icon name={item.icon} />
      {item.shortLabel ? (
        <>
          <span className={styles.labelFull}>{item.label}</span>
          <span className={styles.labelShort}>{item.shortLabel}</span>
        </>
      ) : (
        <span>{item.label}</span>
      )}
    </NavLink>
  );
}

function NavGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.navGroup}>
      <span className={styles.navGroupTitle}>{title}</span>
      {children}
    </div>
  );
}

/** Desktop sidebar + mobile bottom bar, mirroring extension/chrome/app.html. */
export function AppShell() {
  const { t } = useI18n();
  const mainRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const location = useLocation();
  const isPlayPage = useMatch("/play") !== null;
  const closeMenu = () => menuRef.current?.removeAttribute("open");
  const play: NavItem = { to: "/play", icon: "gamepad", label: t("nav.play") };

  const daily: NavItem[] = [
    { to: "/home", icon: "home", label: t("nav.today"), subject: styles.subjectHome },
    {
      to: "/reading",
      icon: "reading",
      label: t("nav.reading"),
      shortLabel: t("nav.readingShort"),
      subject: styles.subjectReading,
    },
  ];
  const learn: NavItem[] = [
    { to: "/grammar", icon: "grammar", label: t("nav.grammar"), subject: styles.subjectGrammar },
    {
      to: "/ipa",
      icon: "ipa",
      label: t("nav.pronunciation"),
      shortLabel: t("nav.ipaShort"),
      subject: styles.subjectIpa,
    },
  ];
  const words: NavItem[] = [
    {
      to: "/library",
      icon: "library",
      label: t("nav.library"),
      shortLabel: t("nav.libraryShort"),
      subject: styles.subjectLibrary,
    },
  ];
  const utilities: NavItem[] = [
    { to: "/progress", icon: "progress", label: t("nav.progress") },
    { to: "/mistakes", icon: "review", label: t("nav.mistakes") },
    { to: "/settings", icon: "settings", label: t("nav.settings") },
  ];

  return (
    <>
      <a
        className={styles.skipLink}
        href="#main"
        onClick={(event) => {
          event.preventDefault();
          mainRef.current?.focus();
        }}
      >
        {t("app.skipToContent")}
      </a>
      <div className={styles.layout}>
        <aside className={styles.sidebar}>
          <NavLink className={styles.brand} to="/home" aria-label={t("a11y.vadeToday")}>
            <img className={styles.brandMark} src={brandMarkUrl} alt="" />
            <span className={styles.brandCopy}>
              <strong className={styles.brandWordmark}>Vade</strong>
              <small>{t("brand.tagline")}</small>
            </span>
          </NavLink>
          <nav className={styles.nav} aria-label={t("nav.primary")}>
            <NavGroup title={t("nav.daily")}>
              {daily.map((item) => (
                <ShellLink key={item.to} item={item} />
              ))}
            </NavGroup>
            <NavGroup title={t("nav.learn")}>
              {learn.map((item) => (
                <ShellLink key={item.to} item={item} />
              ))}
              <ShellLink item={play} className={styles.desktopPlay} />
            </NavGroup>
            <NavGroup title={t("nav.yourWords")}>
              {words.map((item) => (
                <ShellLink key={item.to} item={item} />
              ))}
            </NavGroup>
          </nav>
          <div className={styles.utility}>
            {utilities.map((item) => (
              <ShellLink key={item.to} item={item} />
            ))}
          </div>
        </aside>
        <header className={styles.mobileTopbar}>
          <NavLink className={styles.mobileBrand} to="/home" aria-label={t("a11y.vadeToday")}>
            <img src={brandMarkUrl} width={28} height={28} alt="" />
            <strong>Vade</strong>
          </NavLink>
          <details
            className={styles.mobileMenu}
            ref={menuRef}
            key={location.pathname}
            onKeyDown={(event) => {
              if (event.key === "Escape" && event.currentTarget.open) {
                event.preventDefault();
                closeMenu();
                event.currentTarget.querySelector("summary")?.focus();
              }
            }}
          >
            <summary aria-label={t("nav.utilities")}>
              <Icon name="more-horizontal" />
            </summary>
            <nav aria-label={t("nav.utilities")}>
              <ShellLink item={play} onNavigate={closeMenu} />
              {utilities.map((item) => (
                <ShellLink key={item.to} item={item} onNavigate={closeMenu} />
              ))}
            </nav>
          </details>
        </header>
        <main
          id="main"
          className={isPlayPage ? `${styles.main} ${styles.mainPlay}` : styles.main}
          ref={mainRef}
          tabIndex={-1}
        >
          <Outlet />
        </main>
        {/* Restores scroll on Back (e.g. Library → word → Library). */}
        <ScrollRestoration />
      </div>
    </>
  );
}
