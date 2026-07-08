import type { TextStreamPart, ToolSet } from "ai";
import { assert, it } from "vitest";

import { normalizePart } from "./normalize";

type Part = TextStreamPart<ToolSet>;

it("normalizes reasoning parts as reasoning part events", () => {
  assert.deepStrictEqual(
    normalizePart<ToolSet>({ type: "reasoning-start", id: "r1" }, 0),
    {
      type: "part-start",
      kind: "reasoning",
      id: "r1",
    },
  );
  assert.deepStrictEqual(
    normalizePart<ToolSet>(
      { type: "reasoning-delta", id: "r1", text: "thinking" },
      0,
    ),
    { type: "part-delta", kind: "reasoning", id: "r1", text: "thinking" },
  );
  assert.deepStrictEqual(
    normalizePart<ToolSet>({ type: "reasoning-end", id: "r1" }, 0),
    {
      type: "part-end",
      kind: "reasoning",
      id: "r1",
    },
  );
});

it("normalizes streamed tool input as tool-input part events", () => {
  assert.deepStrictEqual(
    normalizePart<ToolSet>(
      { type: "tool-input-start", id: "call-1", toolName: "search" },
      1,
    ),
    {
      type: "part-start",
      kind: "tool-input",
      id: "call-1",
      toolName: "search",
    },
  );
  assert.deepStrictEqual(
    normalizePart<ToolSet>(
      { type: "tool-input-delta", id: "call-1", delta: '{"q":' },
      1,
    ),
    { type: "part-delta", kind: "tool-input", id: "call-1", text: '{"q":' },
  );
  assert.deepStrictEqual(
    normalizePart<ToolSet>({ type: "tool-input-end", id: "call-1" }, 1),
    {
      type: "part-end",
      kind: "tool-input",
      id: "call-1",
    },
  );
});

it("ignores parts without a loop-level representation", () => {
  const ignored: Part[] = [
    { type: "raw", rawValue: { some: "chunk" } },
    { type: "source", sourceType: "url", id: "s1", url: "https://example.com" },
    { type: "custom", kind: "acme.widget" },
  ];
  for (const part of ignored) {
    assert.strictEqual(normalizePart(part, 0), undefined);
  }
});
