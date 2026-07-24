import { runLoop } from "@hena-dev/loop";
import { jsonSchema, tool } from "ai";
import { assert, it } from "vitest";

import { defaultModel, languageModel } from "./registry";

const skip = process.env.HENA_E2E === undefined;
const LIVE_TIMEOUT_MS = 30_000;

function resolveModelId(): string {
  const modelId = defaultModel();
  if (modelId === undefined) {
    throw new Error(
      "HENA_E2E is set but no provider API key was found in the environment",
    );
  }
  return modelId;
}

it.skipIf(skip)(
  "streams text end-to-end from a real provider",
  async () => {
    const model = languageModel(resolveModelId());

    const result = await runLoop(
      { model },
      {
        messages: [
          { role: "user", content: 'Reply with the single word "pong".' },
        ],
      },
    );

    assert.ok((await result.text).toLowerCase().includes("pong"));
  },
  LIVE_TIMEOUT_MS,
);

it.skipIf(skip)(
  "completes a tool round-trip with a real provider",
  async () => {
    const model = languageModel(resolveModelId());
    const add = tool({
      description: "Add two numbers",
      inputSchema: jsonSchema<{ a: number; b: number }>({
        type: "object",
        properties: { a: { type: "number" }, b: { type: "number" } },
        required: ["a", "b"],
      }),
      execute: ({ a, b }) => a + b,
    });

    const result = await runLoop(
      { model, tools: { add } },
      {
        messages: [
          {
            role: "user",
            content:
              "Use the add tool to compute 12 + 30, then reply with only the final number.",
          },
        ],
      },
    );
    const [text, steps] = [await result.text, await result.steps];

    assert.ok(steps.length >= 2, "expected a tool call and a follow-up step");
    assert.ok(text.includes("42"));
  },
  LIVE_TIMEOUT_MS,
);
