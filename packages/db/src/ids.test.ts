import { afterEach, assert, describe, it, vi } from "vitest";

import { newId } from "./ids";

const crockfordBody = /^[0-9abcdefghjkmnpqrstvwxyz]{26}$/;

afterEach(() => {
  vi.useRealTimers();
});

describe("newId", () => {
  it("prefixes the id and uses a fixed 26 character body", () => {
    const id = newId("prj");
    const [prefix, body] = id.split("_");

    assert.strictEqual(prefix, "prj");
    assert.strictEqual(body?.length, 26);
  });

  it("only emits crockford base32 characters", () => {
    const body = newId("ses").slice(4);

    assert.match(body, crockfordBody);
  });

  it("sorts lexicographically by creation time", () => {
    vi.useFakeTimers();

    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const older = newId("msg");
    vi.setSystemTime(new Date("2026-06-01T00:00:00.000Z"));
    const newer = newId("msg");

    assert.isTrue(older < newer, `${older} should sort before ${newer}`);
  });

  it("produces unique ids within the same millisecond", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const ids = new Set(Array.from({ length: 500 }, () => newId("prt")));

    assert.strictEqual(ids.size, 500);
  });
});
