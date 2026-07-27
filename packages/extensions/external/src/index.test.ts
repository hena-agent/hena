import { assert, it } from "vitest";

import { externalExtensionsPackageName } from "./index";

it("exposes the external extensions package name", () => {
  assert.strictEqual(
    externalExtensionsPackageName,
    "@hena-dev/extensions-external",
  );
});
