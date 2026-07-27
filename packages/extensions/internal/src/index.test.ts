import { assert, it } from "vitest";

import { internalExtensionsPackageName } from "./index";

it("exposes the internal extensions package name", () => {
  assert.strictEqual(
    internalExtensionsPackageName,
    "@hena-dev/extensions-internal",
  );
});
