import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { createWebPlatform } from "../../platform/web";
import { Root } from "../../ui/Root";
import { webRoutes } from "../../ui/routes";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <Root platform={createWebPlatform()}>
    <RouterProvider router={createBrowserRouter(webRoutes)} />
  </Root>,
);
