import { describe, it, expect } from "vitest";
import React from "react";
import { render } from "ink-testing-library";
import { Text } from "ink";
import {
  StepHeader,
  StepDone,
  ReceiptLine,
  FooterHints,
  Gutter,
} from "../../src/tui/components/steps.js";
import { InlineField } from "../../src/tui/components/InlineField.js";
import { ConfirmLine } from "../../src/tui/components/ConfirmLine.js";
import { PlanLines } from "../../src/tui/components/PlanLines.js";

const tick = () => new Promise((r) => setTimeout(r, 20));

describe("StepHeader", () => {
  it("renders ┌ and the title", () => {
    const { lastFrame } = render(<StepHeader title="init" />);
    const frame = lastFrame()!;
    expect(frame).toContain("┌");
    expect(frame).toContain("pipro");
    expect(frame).toContain("init");
  });
});

describe("StepDone", () => {
  it("renders ◇ + label + value", () => {
    const { lastFrame } = render(<StepDone label="Project name" value="my-app" />);
    const frame = lastFrame()!;
    expect(frame).toContain("◇");
    expect(frame).toContain("Project name");
    expect(frame).toContain("my-app");
  });
});

describe("ReceiptLine", () => {
  it("renders ✓ for done with message", () => {
    const { lastFrame } = render(
      <ReceiptLine status="done" label="Installed deps" message="12 packages" />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("✓");
    expect(frame).toContain("Installed deps");
    expect(frame).toContain("12 packages");
  });

  it("renders ✗ for failed", () => {
    const { lastFrame } = render(
      <ReceiptLine status="failed" label="Build" message="exit code 1" />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("✗");
    expect(frame).toContain("Build");
    expect(frame).toContain("exit code 1");
  });

  it("renders ○ for skipped", () => {
    const { lastFrame } = render(<ReceiptLine status="skipped" label="Lint" />);
    const frame = lastFrame()!;
    expect(frame).toContain("○");
    expect(frame).toContain("Lint");
  });
});

describe("FooterHints", () => {
  it("joins hints with ' · '", () => {
    const { lastFrame } = render(<FooterHints hints={["enter submit", "esc cancel"]} />);
    const frame = lastFrame()!;
    expect(frame).toContain("enter submit · esc cancel");
    expect(frame).toContain("│");
  });
});

describe("Gutter", () => {
  it("prefixes children with │", () => {
    const { lastFrame } = render(
      <Gutter>
        <Text>hello</Text>
      </Gutter>,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("│");
    expect(frame).toContain("hello");
  });
});

describe("InlineField", () => {
  it("submits typed value on enter", async () => {
    let submitted = "";
    const { stdin } = render(
      <InlineField label="Project name" onSubmit={(v) => (submitted = v)} />,
    );
    await tick();
    stdin.write("my-app");
    await tick();
    stdin.write("\r");
    await tick();
    expect(submitted).toBe("my-app");
  });

  it("renders the │ gutter and label", async () => {
    const { lastFrame } = render(<InlineField label="Project name" onSubmit={() => {}} />);
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("│");
    expect(frame).toContain("Project name");
  });

  it("cancels on esc", async () => {
    let cancelled = false;
    const { stdin } = render(
      <InlineField label="Project name" onSubmit={() => {}} onCancel={() => (cancelled = true)} />,
    );
    await tick();
    stdin.write("");
    await tick();
    expect(cancelled).toBe(true);
  });
});

describe("ConfirmLine", () => {
  it("fires onYes on 'y'", async () => {
    let yes = false;
    const { stdin } = render(
      <ConfirmLine label="Continue?" onYes={() => (yes = true)} onNo={() => {}} />,
    );
    await tick();
    stdin.write("y");
    await tick();
    expect(yes).toBe(true);
  });

  it("fires onYes on enter", async () => {
    let yes = false;
    const { stdin } = render(
      <ConfirmLine label="Continue?" onYes={() => (yes = true)} onNo={() => {}} />,
    );
    await tick();
    stdin.write("\r");
    await tick();
    expect(yes).toBe(true);
  });

  it("fires onNo on 'n'", async () => {
    let no = false;
    const { stdin } = render(
      <ConfirmLine label="Continue?" onYes={() => {}} onNo={() => (no = true)} />,
    );
    await tick();
    stdin.write("n");
    await tick();
    expect(no).toBe(true);
  });

  it("fires onNo on esc", async () => {
    let no = false;
    const { stdin } = render(
      <ConfirmLine label="Continue?" onYes={() => {}} onNo={() => (no = true)} />,
    );
    await tick();
    stdin.write("");
    await tick();
    expect(no).toBe(true);
  });

  it("fires extraKeys handler on its key", async () => {
    let editHit = false;
    const { stdin } = render(
      <ConfirmLine
        label="Continue?"
        onYes={() => {}}
        onNo={() => {}}
        extraKeys={{ e: () => (editHit = true) }}
      />,
    );
    await tick();
    stdin.write("e");
    await tick();
    expect(editHit).toBe(true);
  });

  it("renders ◆, label, and hints", async () => {
    const { lastFrame } = render(
      <ConfirmLine label="Continue?" onYes={() => {}} onNo={() => {}} yesHint="Y" noHint="n" />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("◆");
    expect(frame).toContain("Continue?");
    expect(frame).toContain("Y");
    expect(frame).toContain("n");
  });

  it("renders an optional dim hint after the yes/no words for surfacing extra keys", async () => {
    const { lastFrame } = render(
      <ConfirmLine
        label="Apply these changes?"
        onYes={() => {}}
        onNo={() => {}}
        hint="y apply · s save as preset · n cancel"
      />,
    );
    await tick();
    const frame = lastFrame()!;
    expect(frame).toContain("yes no");
    expect(frame).toContain("y apply · s save as preset · n cancel");
  });
});

describe("PlanLines", () => {
  it("shows +, −, and note lines", () => {
    const { lastFrame } = render(
      <PlanLines adds={["src/index.ts"]} removes={["src/old.ts"]} notes={["dry run"]} />,
    );
    const frame = lastFrame()!;
    expect(frame).toContain("+ src/index.ts");
    expect(frame).toContain("− src/old.ts");
    expect(frame).toContain("dry run");
    expect(frame).toContain("│");
  });
});
