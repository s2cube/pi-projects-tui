import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { Menu } from "../../src/tui/components/Menu.js";
import { Picker } from "../../src/tui/components/Picker.js";
import { Review } from "../../src/tui/components/Review.js";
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

describe("Picker", () => {
  const items = [
    { id: "fav", name: "Fav thing", favourite: true, categories: ["agents"] },
    { id: "a", name: "Apple", categories: ["fruit"], description: "a fruit" },
    { id: "b", name: "Banana", categories: ["fruit"] },
  ];

  it("groups favourites first and toggles with space", async () => {
    let result: string[] | null = null;
    const { lastFrame, stdin } = render(
      <Picker items={items} onSubmit={(ids) => (result = ids)} />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame.indexOf("★ Favourites")).toBeGreaterThanOrEqual(0);
    expect(frame.indexOf("★ Favourites")).toBeLessThan(frame.indexOf("fruit"));
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[x] Fav thing");
    stdin.write("\r");
    await tick();
    expect(result).toEqual(["fav"]);
  });

  it("respects initialChecked and unchecking", async () => {
    let result: string[] | null = null;
    const { lastFrame, stdin } = render(
      <Picker items={items} initialChecked={["a"]} onSubmit={(ids) => (result = ids)} />,
    );
    await tick();
    expect(lastFrame()).toContain("[x] Apple");
    stdin.write(DOWN); // move to Apple (row after Fav)
    await tick();
    stdin.write(" ");
    await tick();
    expect(lastFrame()).toContain("[ ] Apple");
    stdin.write("\r");
    await tick();
    expect(result).toEqual([]);
  });

  it("filters by typing", async () => {
    const { lastFrame, stdin } = render(<Picker items={items} onSubmit={() => {}} />);
    await tick();
    stdin.write("ban");
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("Banana");
    expect(frame).not.toContain("Apple");
  });
});

describe("Review", () => {
  it("confirms with y", async () => {
    let confirmed = false;
    const { lastFrame, stdin } = render(
      <Review
        title="Apply?"
        lines={["do thing"]}
        onConfirm={() => (confirmed = true)}
        onCancel={() => {}}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("do thing");
    stdin.write("y");
    await tick();
    expect(confirmed).toBe(true);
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
