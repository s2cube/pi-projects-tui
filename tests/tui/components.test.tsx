import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { Menu } from "../../src/tui/components/Menu.js";

const tick = () => new Promise((r) => setTimeout(r, 20));
const DOWN = "[B";

describe("Menu", () => {
  it("navigates with arrows and selects with enter", async () => {
    let selected = "";
    const { lastFrame, stdin } = render(
      <Menu
        items={[
          { id: "a", label: "Alpha" },
          { id: "b", label: "Beta", description: "second" },
        ]}
        onSelect={(id) => (selected = id)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("❯ Alpha");
    stdin.write(DOWN);
    await tick();
    expect(lastFrame()).toContain("❯ Beta");
    stdin.write("\r");
    await tick();
    expect(selected).toBe("b");
  });

  it("no-ops enter/arrows when items is empty (no crash, no selection)", async () => {
    let selected: string | null = null;
    const { lastFrame, stdin } = render(<Menu items={[]} onSelect={(id) => (selected = id)} />);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write("\r");
    await tick();
    expect(selected).toBeNull();
    expect(lastFrame()).not.toContain("undefined");
  });
});
