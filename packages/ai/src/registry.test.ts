import { NoSuchProviderError } from "ai";
import { assert, it } from "vitest";

import {
  apiKeyOption,
  defaultModel,
  detectProviders,
  languageModel,
  registry,
} from "./registry";

it("detects no providers when no keys are set", () => {
  assert.deepStrictEqual(detectProviders({}), []);
});

it("defaults to process.env when no env is passed", () => {
  assert.deepStrictEqual(detectProviders(), detectProviders(process.env));
});

it("detects anthropic from ANTHROPIC_API_KEY", () => {
  assert.deepStrictEqual(detectProviders({ ANTHROPIC_API_KEY: "x" }), [
    "anthropic",
  ]);
});

it("detects openai from OPENAI_API_KEY", () => {
  assert.deepStrictEqual(detectProviders({ OPENAI_API_KEY: "x" }), ["openai"]);
});

it("detects google from GOOGLE_GENERATIVE_AI_API_KEY", () => {
  assert.deepStrictEqual(
    detectProviders({ GOOGLE_GENERATIVE_AI_API_KEY: "x" }),
    ["google"],
  );
});

it("detects opencode from OPENCODE_API_KEY", () => {
  assert.deepStrictEqual(detectProviders({ OPENCODE_API_KEY: "x" }), [
    "opencode",
  ]);
});

it("orders detected providers anthropic > openai > google > opencode", () => {
  assert.deepStrictEqual(
    detectProviders({
      OPENCODE_API_KEY: "x",
      GOOGLE_GENERATIVE_AI_API_KEY: "x",
      OPENAI_API_KEY: "x",
      ANTHROPIC_API_KEY: "x",
    }),
    ["anthropic", "openai", "google", "opencode"],
  );
});

it("returns undefined default model when no keys are set", () => {
  assert.strictEqual(defaultModel({}), undefined);
});

it("defaults to process.env when no env is passed", () => {
  assert.strictEqual(defaultModel(), defaultModel(process.env));
});

it("picks the only detected provider as the default model", () => {
  assert.strictEqual(
    defaultModel({ GOOGLE_GENERATIVE_AI_API_KEY: "x" }),
    "google/gemini-3-pro-preview",
  );
});

it("prefers anthropic over other detected providers", () => {
  assert.strictEqual(
    defaultModel({
      GOOGLE_GENERATIVE_AI_API_KEY: "x",
      ANTHROPIC_API_KEY: "x",
    }),
    "anthropic/claude-sonnet-5",
  );
});

it("picks opencode as the default model only when nothing else is set", () => {
  assert.strictEqual(
    defaultModel({ OPENCODE_API_KEY: "x" }),
    "opencode/deepseek-v4-flash-free",
  );
});

it("prefers google over opencode", () => {
  assert.strictEqual(
    defaultModel({
      OPENCODE_API_KEY: "x",
      GOOGLE_GENERATIVE_AI_API_KEY: "x",
    }),
    "google/gemini-3-pro-preview",
  );
});

it("resolves a registered model by provider/model-id (literal)", () => {
  const model = registry.languageModel("anthropic/claude-sonnet-5");
  assert.strictEqual(model.modelId, "claude-sonnet-5");
});

it("resolves a model from a plain runtime string", () => {
  const model = languageModel("openai/gpt-5.2");
  assert.strictEqual(model.modelId, "gpt-5.2");
});

it("resolves the opencode (OpenAI-compatible) model", () => {
  const model = languageModel("opencode/deepseek-v4-flash-free");
  assert.strictEqual(model.modelId, "deepseek-v4-flash-free");
});

it("omits apiKey when none is configured", () => {
  assert.deepStrictEqual(apiKeyOption(undefined), {});
});

it("includes apiKey when configured", () => {
  assert.deepStrictEqual(apiKeyOption("secret"), { apiKey: "secret" });
});

it("throws for an unregistered provider", () => {
  assert.throws(
    () => languageModel("does-not-exist/some-model"),
    NoSuchProviderError,
  );
});

it("throws for a malformed id with no separator", () => {
  assert.throws(() => languageModel("not-a-valid-id"), NoSuchProviderError);
});

it("reports available providers from the actual registry, not a separately maintained list", () => {
  try {
    languageModel("does-not-exist/some-model");
    assert.fail("expected languageModel to throw");
  } catch (error) {
    if (!(error instanceof NoSuchProviderError)) {
      throw error;
    }
    assert.deepStrictEqual([...error.availableProviders].sort(), [
      "anthropic",
      "google",
      "openai",
      "opencode",
    ]);
  }
});
