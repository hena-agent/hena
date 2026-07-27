import { assert, describe, it } from "vitest";

import { databaseFileName, resolveDataDir } from "./paths";

const home = "/home/ada";

describe("resolveDataDir", () => {
  it("prefers the HENA_DATA_DIR override on every platform", () => {
    const dir = resolveDataDir({
      env: { HENA_DATA_DIR: "/tmp/hena-test", XDG_DATA_HOME: "/ignored" },
      homeDir: home,
      platform: "linux",
    });

    assert.strictEqual(dir, "/tmp/hena-test");
  });

  it("resolves a relative HENA_DATA_DIR against the process cwd", () => {
    const dir = resolveDataDir({
      env: { HENA_DATA_DIR: "relative/dir" },
      homeDir: home,
      platform: "linux",
    });

    assert.strictEqual(dir, `${process.cwd()}/relative/dir`);
  });

  it("uses XDG_DATA_HOME when set on unix platforms", () => {
    const dir = resolveDataDir({
      env: { XDG_DATA_HOME: "/home/ada/data" },
      homeDir: home,
      platform: "linux",
    });

    assert.strictEqual(dir, "/home/ada/data/hena");
  });

  it("falls back to ~/.local/share on linux", () => {
    const dir = resolveDataDir({ env: {}, homeDir: home, platform: "linux" });

    assert.strictEqual(dir, "/home/ada/.local/share/hena");
  });

  it("uses the same XDG convention on darwin", () => {
    const dir = resolveDataDir({ env: {}, homeDir: home, platform: "darwin" });

    assert.strictEqual(dir, "/home/ada/.local/share/hena");
  });

  it("uses LOCALAPPDATA on windows", () => {
    const dir = resolveDataDir({
      env: { LOCALAPPDATA: "C:\\Users\\ada\\AppData\\Local" },
      homeDir: "C:\\Users\\ada",
      platform: "win32",
    });

    assert.strictEqual(dir, "C:\\Users\\ada\\AppData\\Local/hena");
  });

  it("falls back to the home AppData path on windows", () => {
    const dir = resolveDataDir({
      env: {},
      homeDir: "C:\\Users\\ada",
      platform: "win32",
    });

    assert.strictEqual(dir, "C:\\Users\\ada/AppData/Local/hena");
  });
});

describe("databaseFileName", () => {
  it("uses the plain name for the release channel", () => {
    assert.strictEqual(databaseFileName(undefined), "hena.db");
    assert.strictEqual(databaseFileName("release"), "hena.db");
  });

  it("suffixes non-release channels so dev never touches real data", () => {
    assert.strictEqual(databaseFileName("dev"), "hena-dev.db");
    assert.strictEqual(databaseFileName("nightly"), "hena-nightly.db");
  });
});
