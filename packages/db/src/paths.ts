import { join, resolve } from "node:path";

export interface PathContext {
  env: Record<string, string | undefined>;
  homeDir: string;
  platform: string;
}

const appDirName = "hena";
const releaseChannel = "release";

function baseDir(context: PathContext): string {
  if (context.platform === "win32") {
    return (
      context.env.LOCALAPPDATA ?? join(context.homeDir, "AppData", "Local")
    );
  }
  return context.env.XDG_DATA_HOME ?? join(context.homeDir, ".local", "share");
}

export function resolveDataDir(context: PathContext): string {
  const override = context.env.HENA_DATA_DIR;
  if (override !== undefined) {
    return resolve(override);
  }
  return join(baseDir(context), appDirName);
}

export function databaseFileName(channel: string | undefined): string {
  if (channel === undefined || channel === releaseChannel) {
    return `${appDirName}.db`;
  }
  return `${appDirName}-${channel}.db`;
}
