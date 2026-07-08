import { jsonSchema, tool } from "ai";
import { assert, it } from "vitest";

import type { LoopEvent } from "../events/events";
import { scriptedModel } from "../test-support/mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  toolCallChunk,
  v3Usage,
} from "../test-support/parts";
import { runLoop } from "./run";

const echoInputSchema = jsonSchema<{ value: string }>({
  type: "object",
  properties: { value: { type: "string" } },
  required: ["value"],
});

async function collect(events: AsyncIterable<LoopEvent>): Promise<LoopEvent[]> {
  const all: LoopEvent[] = [];
  for await (const event of events) {
    all.push(event);
  }
  return all;
}

function twoStepScript(): ReadonlyArray<
  ReadonlyArray<Parameters<typeof scriptedModel>[0][number][number]>
> {
  return [
    [
      streamStartChunk(),
      toolCallChunk("call-1", "echo", { value: "hi" }),
      finishChunk("tool-calls", v3Usage(5, 2)),
    ],
    [
      streamStartChunk(),
      ...textChunks("t1", ["done"]),
      finishChunk("stop", v3Usage(9, 4)),
    ],
  ];
}

it("runs a two-step tool loop and emits tool execution events", async () => {
  const model = scriptedModel(twoStepScript());
  const tools = {
    echo: tool({
      inputSchema: echoInputSchema,
      execute: ({ value }) => ({ echoed: value }),
    }),
  };

  const run = runLoop(
    { model, tools, instructions: "Be brief." },
    { messages: [{ role: "user", content: "hi" }] },
  );
  const events = await collect(run.events);

  assert.deepStrictEqual(
    events.map((event) => event.type),
    [
      "run-start",
      "step-start",
      "tool-start",
      "tool-end",
      "step-finish",
      "step-start",
      "part-start",
      "part-delta",
      "part-end",
      "step-finish",
      "run-finish",
    ],
  );
  assert.deepStrictEqual(events[2], {
    type: "tool-start",
    toolCallId: "call-1",
    toolName: "echo",
    input: { value: "hi" },
  });
  assert.deepStrictEqual(events[3], {
    type: "tool-end",
    toolCallId: "call-1",
    toolName: "echo",
    result: { output: { echoed: "hi" } },
  });
  assert.deepStrictEqual(events[1], { type: "step-start", stepIndex: 0 });
  assert.deepStrictEqual(events[5], { type: "step-start", stepIndex: 1 });

  const result = await run.result;
  assert.strictEqual(result.status, "completed");
  assert.strictEqual(result.steps.length, 2);
  assert.deepStrictEqual(
    result.messages.map((message) => message.role),
    ["assistant", "tool", "assistant"],
  );

  const firstCall = model.doStreamCalls[0];
  assert.ok(firstCall);
  assert.deepStrictEqual(firstCall.prompt[0], {
    role: "system",
    content: "Be brief.",
  });
});

it("reports tool execution failures as tool-end events with an error", async () => {
  const model = scriptedModel(twoStepScript());
  const tools = {
    echo: tool({
      inputSchema: echoInputSchema,
      execute: (): { echoed: string } => {
        throw new Error("tool exploded");
      },
    }),
  };

  const run = runLoop(
    { model, tools },
    { messages: [{ role: "user", content: "hi" }] },
  );
  const events = await collect(run.events);

  const toolEnd = events.find((event) => event.type === "tool-end");
  assert.ok(toolEnd?.type === "tool-end");
  assert.strictEqual(toolEnd.toolCallId, "call-1");
  assert.ok("error" in toolEnd.result);
  assert.ok(toolEnd.result.error instanceof Error);
  assert.strictEqual(toolEnd.result.error.message, "tool exploded");

  const result = await run.result;
  assert.strictEqual(result.status, "completed");
  assert.strictEqual(result.finishReason, "stop");
});

it("emits tool-update events for preliminary tool results", async () => {
  const model = scriptedModel(twoStepScript());
  const tools = {
    echo: tool({
      inputSchema: echoInputSchema,
      execute: async function* ({ value }) {
        yield await Promise.resolve({ echoed: `${value}?` });
        yield { echoed: `${value}!` };
      },
    }),
  };

  const run = runLoop(
    { model, tools },
    { messages: [{ role: "user", content: "hi" }] },
  );
  const events = await collect(run.events);

  const toolEvents = events.filter(
    (event) => event.type === "tool-update" || event.type === "tool-end",
  );
  // The SDK streams every yield as a preliminary result before the final one.
  assert.deepStrictEqual(toolEvents, [
    {
      type: "tool-update",
      toolCallId: "call-1",
      toolName: "echo",
      output: { echoed: "hi?" },
    },
    {
      type: "tool-update",
      toolCallId: "call-1",
      toolName: "echo",
      output: { echoed: "hi!" },
    },
    {
      type: "tool-end",
      toolCallId: "call-1",
      toolName: "echo",
      result: { output: { echoed: "hi!" } },
    },
  ]);
});
