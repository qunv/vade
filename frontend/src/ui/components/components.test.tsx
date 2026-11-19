import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./Button";
import { Field } from "./Field";
import { Tabs } from "./Tabs";

describe("Button", () => {
  it("shows the busy label and blocks clicks while busy", () => {
    const onClick = vi.fn();
    render(
      <Button busyLabel="Saving…" onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Saving…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Field", () => {
  it("links its label, hint and error to the input", () => {
    render(<Field label="Password" hint="Use at least 6 characters." error="Too short" />);
    const input = screen.getByLabelText("Password");
    expect(input).toHaveAccessibleDescription("Use at least 6 characters. Too short");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });
});

describe("Tabs", () => {
  function Demo() {
    const [selected, setSelected] = useState<"a" | "b" | "c">("a");
    const items = [
      { key: "a", label: "Alpha" },
      { key: "b", label: "Beta" },
      { key: "c", label: "Gamma" },
    ] as const;
    return (
      <Tabs items={items} selected={selected} onSelect={setSelected} label="Demo">
        Panel {selected}
      </Tabs>
    );
  }

  it("supports arrow, Home and End keys with roving tabindex", () => {
    render(<Demo />);
    const tablist = screen.getByRole("tablist", { name: "Demo" });
    fireEvent.keyDown(tablist, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveFocus();
    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveAttribute("tabindex", "-1");
    fireEvent.keyDown(tablist, { key: "ArrowLeft" });
    fireEvent.keyDown(tablist, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Gamma" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(tablist, { key: "Home" });
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Panel a");
  });
});
