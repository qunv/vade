import { Navigate, type RouteObject } from "react-router";
import { AppShell } from "./shell/AppShell";
import { AuthScreen } from "./screens/AuthScreen";
import { CodeExchangeScreen } from "./screens/CodeExchangeScreen";
import { RequireAuth } from "./screens/RequireAuth";
import { DetailScreen } from "./library/DetailScreen";
import { LibraryScreen } from "./library/LibraryScreen";
import { StudyScreen } from "./study/StudyScreen";
import { TodayScreen } from "./today/TodayScreen";

// Screens outside the daily loop load on first visit, so the start-up bundle
// carries Today/Study/Library and not the grammar and IPA lesson data.
const grammar = () => import("./grammar/GrammarScreen").then((m) => ({ Component: m.GrammarScreen }));
const ipa = () => import("./ipa/IpaScreen").then((m) => ({ Component: m.IpaScreen }));
const play = () => import("./game/GameScreen").then((m) => ({ Component: m.GameScreen }));
const reading = () => import("./reading/ReadingScreen").then((m) => ({ Component: m.ReadingScreen }));
const progress = () => import("./progress/ProgressScreen").then((m) => ({ Component: m.ProgressScreen }));
const mistakes = () => import("./mistakes/MistakesScreen").then((m) => ({ Component: m.MistakesScreen }));
const settings = () => import("./settings/SettingsScreen").then((m) => ({ Component: m.SettingsScreen }));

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
      { path: "/progress", lazy: progress },
      { path: "/mistakes", lazy: mistakes },
      { path: "/home", element: <TodayScreen /> },
      { path: "/library", element: <LibraryScreen /> },
      { path: "/reading", lazy: reading },
      { path: "/play", lazy: play },
      { path: "/ipa", lazy: ipa },
      { path: "/grammar", lazy: grammar },
      { path: "/grammar/group/:groupId", lazy: grammar },
      { path: "/grammar/:topicId", lazy: grammar },
      { path: "/library/:id", element: <DetailScreen /> },
      { path: "/settings", lazy: settings },
    ],
  },
  { path: "*", element: <Navigate to="/home" replace /> },
];
