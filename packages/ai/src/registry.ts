import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { createProviderRegistry, NoSuchProviderError } from "ai";

const PROVIDERS = [
  {
    id: "anthropic",
    apiKeyEnvVar: "ANTHROPIC_API_KEY",
    defaultModelId: "claude-sonnet-5",
  },
  {
    id: "openai",
    apiKeyEnvVar: "OPENAI_API_KEY",
    defaultModelId: "gpt-5.2",
  },
  {
    id: "google",
    apiKeyEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    defaultModelId: "gemini-3-pro-preview",
  },
  {
    id: "opencode",
    apiKeyEnvVar: "OPENCODE_API_KEY",
    defaultModelId: "deepseek-v4-flash-free",
  },
] as const;

export function apiKeyOption(
  apiKey: string | undefined,
): { apiKey: string } | Record<string, never> {
  return apiKey === undefined ? {} : { apiKey };
}

const opencode = createOpenAICompatible({
  name: "opencode",
  baseURL: "https://opencode.ai/zen/v1",
  ...apiKeyOption(process.env.OPENCODE_API_KEY),
});

const providers: {
  anthropic: typeof anthropic;
  google: typeof google;
  openai: typeof openai;
  opencode: typeof opencode;
} = { anthropic, google, openai, opencode };
const REGISTERED_PROVIDER_IDS: string[] = Object.keys(providers);

export const registry = createProviderRegistry(providers, {
  separator: "/",
});

function isRegistryModelId(
  id: string,
): id is Parameters<typeof registry.languageModel>[0] {
  return REGISTERED_PROVIDER_IDS.some((providerId) =>
    id.startsWith(`${providerId}/`),
  );
}

export function languageModel(id: string): LanguageModelV4 {
  if (!isRegistryModelId(id)) {
    const separatorIndex = id.indexOf("/");
    throw new NoSuchProviderError({
      modelId: id,
      modelType: "languageModel",
      providerId: separatorIndex === -1 ? id : id.slice(0, separatorIndex),
      availableProviders: REGISTERED_PROVIDER_IDS,
    });
  }
  return registry.languageModel(id);
}

export function detectProviders(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return PROVIDERS.filter(
    (provider) => env[provider.apiKeyEnvVar] !== undefined,
  ).map((provider) => provider.id);
}

export function defaultModel(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const provider = PROVIDERS.find(
    (candidate) => env[candidate.apiKeyEnvVar] !== undefined,
  );
  return provider === undefined
    ? undefined
    : `${provider.id}/${provider.defaultModelId}`;
}
