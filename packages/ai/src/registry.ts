import { anthropic } from "@ai-sdk/anthropic";
import { google } from "@ai-sdk/google";
import { openai } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModelV4 } from "@ai-sdk/provider";
import { createProviderRegistry, NoSuchProviderError } from "ai";

export function apiKeyOption(
  apiKey: string | undefined,
): { apiKey: string } | Record<string, never> {
  return apiKey === undefined ? {} : { apiKey };
}

const PROVIDERS = {
  anthropic: {
    provider: anthropic,
    apiKeyEnvVar: "ANTHROPIC_API_KEY",
    defaultModelId: "claude-sonnet-5",
  },
  openai: {
    provider: openai,
    apiKeyEnvVar: "OPENAI_API_KEY",
    defaultModelId: "gpt-5.2",
  },
  google: {
    provider: google,
    apiKeyEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY",
    defaultModelId: "gemini-3-pro-preview",
  },
  opencode: {
    provider: createOpenAICompatible({
      name: "opencode",
      baseURL: "https://opencode.ai/zen/v1",
      ...apiKeyOption(process.env.OPENCODE_API_KEY),
    }),
    apiKeyEnvVar: "OPENCODE_API_KEY",
    defaultModelId: "deepseek-v4-flash-free",
  },
} as const;

export const registry = createProviderRegistry(
  {
    anthropic: PROVIDERS.anthropic.provider,
    openai: PROVIDERS.openai.provider,
    google: PROVIDERS.google.provider,
    opencode: PROVIDERS.opencode.provider,
  },
  { separator: "/" },
);

function hasProviderSeparator(
  id: string,
): id is Parameters<typeof registry.languageModel>[0] {
  return id.includes("/");
}

export function languageModel(id: string): LanguageModelV4 {
  if (!hasProviderSeparator(id)) {
    throw new NoSuchProviderError({
      modelId: id,
      modelType: "languageModel",
      providerId: id,
      availableProviders: Object.keys(PROVIDERS),
    });
  }
  return registry.languageModel(id);
}

export function detectProviders(
  env: Record<string, string | undefined> = process.env,
): string[] {
  return Object.entries(PROVIDERS)
    .filter(([, provider]) => env[provider.apiKeyEnvVar] !== undefined)
    .map(([id]) => id);
}

export function defaultModel(
  env: Record<string, string | undefined> = process.env,
): string | undefined {
  const entry = Object.entries(PROVIDERS).find(
    ([, provider]) => env[provider.apiKeyEnvVar] !== undefined,
  );
  return entry === undefined
    ? undefined
    : `${entry[0]}/${entry[1].defaultModelId}`;
}
