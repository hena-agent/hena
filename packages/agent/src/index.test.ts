import { assert, it } from "vitest";

import { agentPackageName } from "./index";

it("exposes the agent package name", () => {
  assert.strictEqual(agentPackageName, "@hena-dev/agent");
});
