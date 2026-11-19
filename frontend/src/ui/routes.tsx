import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "./shell/AppShell";
import { AuthScreen } from "./screens/AuthScreen";
import { CodeExchangeScreen } from "./screens/CodeExchangeScreen";
import { ComingSoon } from "./screens/ComingSoon";
import { RequireAuth } from "./screens/RequireAuth";
import { SettingsScreen } from "./screens/SettingsScreen";

const SECTION_TITLES: Readonly<Record<string, string>> = {
  home: "nav.today",
  reading: "nav.reading",
  grammar: "nav.grammar",
  ipa: "nav.pronunciation",
  library: "nav.library",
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
      { path: "/settings", element: <SettingsScreen /> },
    ],
  },
  { path: "*", element: <Navigate to="/home" replace /> },
];
