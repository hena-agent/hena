import { assert, it } from "vitest";

import { desktopPackageName } from "./index";

it("exposes the desktop package name", () => {
  assert.strictEqual(desktopPackageName, "@hena-dev/desktop");
});
