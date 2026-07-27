import { assert, it } from "vitest";

import { serverPackageName } from "./index";

it("exposes the server package name", () => {
  assert.strictEqual(serverPackageName, "@hena-dev/server");
});
