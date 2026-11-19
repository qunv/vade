import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "./shell/AppShell";
import { AuthScreen } from "./screens/AuthScreen";
import { CodeExchangeScreen } from "./screens/CodeExchangeScreen";
import { ComingSoon } from "./screens/ComingSoon";
import { RequireAuth } from "./screens/RequireAuth";
import { SettingsScreen } from "./screens/SettingsScreen";
import { DetailScreen } from "./library/DetailScreen";
import { GrammarScreen } from "./grammar/GrammarScreen";
import { IpaScreen } from "./ipa/IpaScreen";
import { LibraryScreen } from "./library/LibraryScreen";
import { ReadingScreen } from "./reading/ReadingScreen";
import { StudyScreen } from "./study/StudyScreen";
import { TodayScreen } from "./today/TodayScreen";

const SECTION_TITLES: Readonly<Record<string, string>> = {
  progress: "nav.progress",
  mistakes: "nav.mistakes",
};

/** Web routes. Paths match core/navigation APP_SECTIONS and the server's SPA fallback. */
export const webRoutes: RouteObject[] = [
  { path: "/", element: <Navigate to="/home" replace /> },
  { path: "/signin", element: <AuthScreen mode="signin" /> },
  { path: "/signup", element: <AuthScreen mode="signup" /> },
  { path: "/auth/handoff", element: <CodeExchangeScreen kind="handoff" /> },
  { path: "/auth/sso/callback", element: <CodeExchangeScreen kind="sso" /> },
  // Focused study has no navigation chrome, like the extension's review page.
  {
    path: "/review",
    element: (
      <RequireAuth>
        <StudyScreen />
      </RequireAuth>
    ),
  },
  {
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      ...Object.entries(SECTION_TITLES).map(([section, titleKey]) => ({
        path: `/${section}/*`,
        element: <ComingSoon titleKey={titleKey} />,
      })),
      { path: "/home", element: <TodayScreen /> },
      { path: "/library", element: <LibraryScreen /> },
      { path: "/reading", element: <ReadingScreen /> },
      { path: "/ipa", element: <IpaScreen /> },
      { path: "/grammar", element: <GrammarScreen /> },
      { path: "/grammar/group/:groupId", element: <GrammarScreen /> },
      { path: "/grammar/:topicId", element: <GrammarScreen /> },
      { path: "/library/:id", element: <DetailScreen /> },
      { path: "/settings", element: <SettingsScreen /> },
    ],
  },
  { path: "*", element: <Navigate to="/home" replace /> },
];
