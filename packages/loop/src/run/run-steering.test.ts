import type { LanguageModelV3CallOptions } from "@ai-sdk/provider";
import type { ToolSet } from "ai";
import { jsonSchema, tool } from "ai";
import { assert, it } from "vitest";
import { scriptedModel } from "../test-support/mock-model";
import {
  finishChunk,
  streamStartChunk,
  textChunks,
  toolCallChunk,
  v3Usage,
} from "../test-support/parts";
import type { LoopRun } from "./config";
import { runLoop } from "./run";

const userMessages = [{ role: "user", content: "hi" } as const];

function callHasUserText(
  call: LanguageModelV3CallOptions | undefined,
  text: string,
): boolean {
  return (call?.prompt ?? []).some(
    (message) =>
      message.role === "user" && JSON.stringify(message.content).includes(text),
  );
}

function steeringFixture(onToolCall: () => void): {
  model: ReturnType<typeof scriptedModel>;
  tools: ToolSet;
} {
  const model = scriptedModel([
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
  ]);
  const tools = {
    echo: tool({
      inputSchema: jsonSchema<{ value: string }>({
        type: "object",
        properties: { value: { type: "string" } },
        required: ["value"],
      }),
      execute: ({ value }) => {
        onToolCall();
        return { echoed: value };
      },
    }),
  };
  return { model, tools };
}

it("injects steered messages at the next step boundary", async () => {
  let run: LoopRun | undefined;
  const { model, tools } = steeringFixture(() => {
    run?.steer({ role: "user", content: "change course" });
  });

  run = runLoop({ model, tools }, { messages: userMessages });
  const result = await run.result;

  assert.strictEqual(result.status, "completed");
  assert.strictEqual(
    callHasUserText(model.doStreamCalls[0], "change course"),
    false,
  );
  assert.strictEqual(
    callHasUserText(model.doStreamCalls[1], "change course"),
    true,
  );
});

it("merges steered messages with a user prepareStep result", async () => {
  let run: LoopRun | undefined;
  const { model, tools } = steeringFixture(() => {
    run?.steer({ role: "user", content: "change course" });
  });

  run = runLoop(
    {
      model,
      tools,
      prepareStep: ({ stepNumber }) => ({ system: `step ${stepNumber}` }),
    },
    { messages: userMessages },
  );
  await run.result;

  assert.deepStrictEqual(model.doStreamCalls[1]?.prompt[0], {
    role: "system",
    content: "step 1",
  });
  assert.strictEqual(
    callHasUserText(model.doStreamCalls[1], "change course"),
    true,
  );
});

it("lets a user prepareStep messages override win over steering injection", async () => {
  let run: LoopRun | undefined;
  const { model, tools } = steeringFixture(() => {
    run?.steer({ role: "user", content: "change course" });
  });

  run = runLoop(
    {
      model,
      tools,
      prepareStep: ({ messages }) => ({
        messages: messages.filter(
          (message) =>
            !JSON.stringify(message.content).includes("change course"),
        ),
      }),
    },
    { messages: userMessages },
  );
  await run.result;

  assert.strictEqual(
    callHasUserText(model.doStreamCalls[1], "change course"),
    false,
  );
});
