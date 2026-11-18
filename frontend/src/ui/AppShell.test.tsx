import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AppShell } from "./AppShell";
import { PlatformContext } from "./PlatformContext";

describe("AppShell", () => {
  it("shows which platform it runs on", () => {
    render(
      <PlatformContext value={{ kind: "web", version: "1.2.3" }}>
        <AppShell />
      </PlatformContext>,
    );
    expect(screen.getByRole("heading", { name: "Vade" })).toBeInTheDocument();
    expect(screen.getByText("web · v1.2.3")).toBeInTheDocument();
  });

  it("fails loudly without a platform", () => {
    expect(() => render(<AppShell />)).toThrow(/usePlatform/);
  });
});
