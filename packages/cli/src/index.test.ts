import { assert, it } from "vitest";

import { cliPackageName } from "./index";

it("exposes the cli package name", () => {
  assert.strictEqual(cliPackageName, "hena");
});
