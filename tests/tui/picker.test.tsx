import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { Picker, type PickerEntry } from "../../src/tui/components/Picker.js";

const tick = () => new Promise((r) => setTimeout(r, 20));
const DOWN = "[B";
const ESC = "";

const items: PickerEntry[] = [
  {
    id: "fav",
    name: "Fav thing",
    favourite: true,
    categories: ["agents"],
    kind: "package",
    tag: "yours",
  },
  {
    id: "a",
    name: "Apple",
    categories: ["fruit"],
    kind: "package",
    tag: "global",
  },
  {
    id: "b",
    name: "Banana",
    categories: ["fruit"],
    kind: "mcp",
  },
];

describe("Picker", () => {
  it("renders tags after names: ⊙global, ★yours, (mcp)", async () => {
    const { lastFrame } = render(
      <Picker title="t" items={items} onSubmit={() => {}} />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("⊙global");
    expect(frame).toContain("★yours");
    expect(frame).toContain("(mcp)");
  });

  it("pins favourites before category groups", async () => {
    const { lastFrame } = render(
      <Picker title="t" items={items} onSubmit={() => {}} />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame.indexOf("★ favourites")).toBeGreaterThanOrEqual(0);
    expect(frame.indexOf("★ favourites")).toBeLessThan(frame.indexOf("fruit"));
  });

  it("space toggle fires onChange with the current checked ids", async () => {
    let changed: string[] | null = null;
    const { stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onChange={(ids) => (changed = ids)}
      />,
    );
    await tick();
    stdin.write(DOWN); // move to Apple
    await tick();
    stdin.write(" ");
    await tick();
    expect(changed).toEqual(["a"]);
  });

  it("enter submits the checked set", async () => {
    let result: string[] | null = null;
    const { stdin } = render(
      <Picker title="t" items={items} onSubmit={(ids) => (result = ids)} />,
    );
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(" ");
    await tick();
    stdin.write("\r");
    await tick();
    expect(result).toEqual(["a"]);
  });

  it("narrows results via / filter mode", async () => {
    const { lastFrame, stdin } = render(
      <Picker title="t" items={items} onSubmit={() => {}} />,
    );
    await tick();
    stdin.write("/");
    await tick();
    stdin.write("ban");
    await tick();
    stdin.write("\r"); // accept filter, back to list mode
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("Banana");
    expect(frame).not.toContain("Apple");
  });

  it("in filter mode, typing 'def' filters instead of triggering d/e/f commands", async () => {
    let removed = "";
    let edited = "";
    let toggled = "";
    const { lastFrame, stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onRemoveEntry={(id) => (removed = id)}
        onEditEntry={(id) => (edited = id)}
        onToggleFavourite={(id) => (toggled = id)}
      />,
    );
    await tick();
    stdin.write("/");
    await tick();
    stdin.write("def");
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("filter: def");
    expect(removed).toBe("");
    expect(edited).toBe("");
    expect(toggled).toBe("");
  });

  it("'f' fires onToggleFavourite with the highlighted id", async () => {
    let toggled = "";
    const { stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onToggleFavourite={(id) => (toggled = id)}
      />,
    );
    await tick();
    stdin.write(DOWN); // move to Apple
    await tick();
    stdin.write("f");
    await tick();
    expect(toggled).toBe("a");
  });

  it("'e' opens two inline fields and fires onEditEntry with typed values", async () => {
    let editedId = "";
    let editedValues: { name: string; description: string } | null = null;
    const { lastFrame, stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onEditEntry={(id, v) => {
          editedId = id;
          editedValues = v;
        }}
      />,
    );
    await tick();
    stdin.write(DOWN); // Fav thing -> Apple
    await tick();
    stdin.write(DOWN); // Apple -> Banana
    await tick();
    stdin.write("e");
    await tick();
    expect(lastFrame()).toContain("Banana"); // prefilled name field
    stdin.write("\r"); // accept prefilled name
    await tick();
    stdin.write("a great yellow fruit");
    await tick();
    stdin.write("\r");
    await tick();
    expect(editedId).toBe("b");
    expect(editedValues).toEqual({ name: "Banana", description: "a great yellow fruit" });
  });

  it("'d' shows a confirm and fires onRemoveEntry only on y", async () => {
    let removedYes = "";
    const { lastFrame, stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onRemoveEntry={(id) => (removedYes = id)}
      />,
    );
    await tick();
    stdin.write(DOWN); // move to Apple
    await tick();
    stdin.write("d");
    await tick();
    expect(lastFrame()).toContain("Remove Apple from your collection?");
    stdin.write("y");
    await tick();
    expect(removedYes).toBe("a");
  });

  it("'d' then 'n' does not fire onRemoveEntry", async () => {
    let removed = "";
    const { stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onRemoveEntry={(id) => (removed = id)}
      />,
    );
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write("d");
    await tick();
    stdin.write("n");
    await tick();
    expect(removed).toBe("");
  });

  it('shows the "+ add something new…" row; enter on it fires onAddNew and its id never appears in onSubmit', async () => {
    let added = false;
    let result: string[] | null = null;
    const { lastFrame, stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={(ids) => (result = ids)}
        onAddNew={() => (added = true)}
      />,
    );
    await tick();
    expect(lastFrame()).toContain("+ add something new…");
    stdin.write(DOWN); // Fav thing -> Apple
    await tick();
    stdin.write(DOWN); // Apple -> Banana
    await tick();
    stdin.write(DOWN); // Banana -> add-new row
    await tick();
    stdin.write("\r");
    await tick();
    expect(added).toBe(true);
    expect(result).toBeNull(); // onAddNew fired instead of onSubmit
  });

  it("space on the add-new row fires onAddNew, not a checkbox toggle", async () => {
    let added = false;
    let changed: string[] | null = null;
    const { stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onAddNew={() => (added = true)}
        onChange={(ids) => (changed = ids)}
      />,
    );
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN);
    await tick();
    stdin.write(DOWN); // now on add-new row
    await tick();
    stdin.write(" ");
    await tick();
    expect(added).toBe(true);
    expect(changed).toBeNull();
  });

  it("narrow mode (columnsOverride: 50) hides group headers and descriptions", async () => {
    const withDescription: PickerEntry[] = [
      { ...items[1], description: "a crisp fruit that grows on trees each autumn season" },
    ];
    const { lastFrame } = render(
      <Picker
        title="t"
        items={[...items.slice(0, 1), ...withDescription, items[2]]}
        onSubmit={() => {}}
        columnsOverride={50}
      />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame).not.toContain("★ favourites");
    expect(frame).not.toContain("fruit");
    expect(frame).not.toContain("a crisp fruit");
    expect(frame).toContain("Apple");
    expect(frame).toContain("Banana");
  });

  it("esc in filter mode clears the filter and returns to list; esc in list mode calls onCancel", async () => {
    let cancelled = false;
    const { lastFrame, stdin } = render(
      <Picker
        title="t"
        items={items}
        onSubmit={() => {}}
        onCancel={() => (cancelled = true)}
      />,
    );
    await tick();
    stdin.write("/");
    await tick();
    stdin.write("ban");
    await tick();
    expect(lastFrame()).not.toContain("Apple");
    stdin.write(ESC);
    await tick();
    expect(cancelled).toBe(false);
    expect(lastFrame()).toContain("Apple");
    stdin.write(ESC);
    await tick();
    expect(cancelled).toBe(true);
  });

  it("esc in list mode with a non-empty applied filter clears it first; a second esc then cancels", async () => {
    let cancelled = false;
    const { lastFrame, stdin } = render(
      <Picker title="t" items={items} onSubmit={() => {}} onCancel={() => (cancelled = true)} />,
    );
    await tick();
    stdin.write("/");
    await tick();
    stdin.write("ban");
    await tick();
    stdin.write("\r"); // apply the filter, back to list mode with "ban" still applied
    await tick();
    expect(lastFrame()).not.toContain("Apple");
    stdin.write(ESC); // list mode, filter still applied -> clears the filter, doesn't cancel
    await tick();
    expect(cancelled).toBe(false);
    expect(lastFrame()).toContain("Apple");
    stdin.write(ESC); // filter now empty -> cancels
    await tick();
    expect(cancelled).toBe(true);
  });

  it("shows edit-mode hints ('enter next · esc cancel') instead of the list-mode hints", async () => {
    const { lastFrame, stdin } = render(<Picker title="t" items={items} onSubmit={() => {}} />);
    await tick();
    stdin.write(DOWN); // move to Apple
    await tick();
    stdin.write("e");
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("enter next");
    expect(frame).toContain("esc cancel");
    expect(frame).not.toContain("space toggle");
  });

  it("shows confirm-remove hints ('y remove · n keep') instead of the list-mode hints", async () => {
    const { lastFrame, stdin } = render(<Picker title="t" items={items} onSubmit={() => {}} />);
    await tick();
    stdin.write(DOWN); // move to Apple
    await tick();
    stdin.write("d");
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("y remove");
    expect(frame).toContain("n keep");
    expect(frame).not.toContain("space toggle");
  });
});
