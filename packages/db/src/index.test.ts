import { assert, it } from "vitest";

import { dbPackageName } from "./index";

it("exposes the db package name", () => {
  assert.strictEqual(dbPackageName, "@hena-dev/db");
});
