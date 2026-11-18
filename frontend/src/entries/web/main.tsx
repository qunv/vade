import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import { createWebPlatform } from "../../platform/web";
import { AppShell } from "../../ui/AppShell";
import { Root } from "../../ui/Root";

const router = createBrowserRouter([
  { path: "/", element: <Navigate to="/home" replace /> },
  { path: "/home", element: <AppShell /> },
  { path: "*", element: <Navigate to="/home" replace /> },
]);

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <Root platform={createWebPlatform()}>
    <RouterProvider router={router} />
  </Root>,
);
