import type { LanguageModelV3CallOptions } from "@ai-sdk/provider";
import { assert, it } from "vitest";
import { toolLoopFixture, userMessages } from "../test-support/fixtures";
import type { LoopRun } from "./config";
import { runLoop } from "./run";

function callHasUserText(
  call: LanguageModelV3CallOptions | undefined,
  text: string,
): boolean {
  return (call?.prompt ?? []).some(
    (message) =>
      message.role === "user" && JSON.stringify(message.content).includes(text),
  );
}

it("injects steered messages at the next step boundary", async () => {
  let run: LoopRun | undefined;
  const { model, tools } = toolLoopFixture(() => {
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
  const { model, tools } = toolLoopFixture(() => {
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
  const { model, tools } = toolLoopFixture(() => {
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
