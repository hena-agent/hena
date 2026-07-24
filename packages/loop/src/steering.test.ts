import { assert, it } from "vitest";

import { createSteeringQueue } from "./steering";

it("starts empty", () => {
  const queue = createSteeringQueue();

  assert.strictEqual(queue.size, 0);
  assert.deepStrictEqual(queue.drain(), []);
});

it("wraps a pushed string as a user message", () => {
  const queue = createSteeringQueue();

  queue.push("hello");

  assert.strictEqual(queue.size, 1);
  assert.deepStrictEqual(queue.drain(), [{ role: "user", content: "hello" }]);
});

it("stores a pushed ModelMessage as-is", () => {
  const queue = createSteeringQueue();

  queue.push({ role: "system", content: "be nice" });

  assert.deepStrictEqual(queue.drain(), [
    { role: "system", content: "be nice" },
  ]);
});

it("drains messages in push order and empties the queue", () => {
  const queue = createSteeringQueue();

  queue.push("first");
  queue.push("second");

  assert.strictEqual(queue.size, 2);
  assert.deepStrictEqual(queue.drain(), [
    { role: "user", content: "first" },
    { role: "user", content: "second" },
  ]);
  assert.strictEqual(queue.size, 0);
  assert.deepStrictEqual(queue.drain(), []);
});
