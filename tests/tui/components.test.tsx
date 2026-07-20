import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { Menu } from "../../src/tui/components/Menu.js";
import { StatusList } from "../../src/tui/components/StatusList.js";

const tick = () => new Promise((r) => setTimeout(r, 20));
const DOWN = "\u001B[B";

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
});

describe("StatusList", () => {
  it("renders status icons", () => {
    const { lastFrame } = render(
      <StatusList
        items={[
          { label: "ok", status: "done" },
          { label: "bad", status: "failed", message: "boom" },
          { label: "meh", status: "skipped" },
        ]}
      />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("✓ ok");
    expect(frame).toContain("✗ bad");
    expect(frame).toContain("boom");
    expect(frame).toContain("○ meh");
  });
});
