import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migrations = await readD1Migrations("./migrations");
  return {
    plugins: [
      cloudflareTest({
        main: "./src/index.ts",
        wrangler: { configPath: "./wrangler.toml" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migrations,
            // Test-only values; real secrets come from .dev.vars / `wrangler secret put`.
            JWT_SECRET: "test-jwt-secret-0123456789abcdef0123456789abcdef",
            ADMIN_BOOTSTRAP_SECRET: "test-admin-secret-0123456789abcdef0123456789",
            RATE_LIMIT_PER_MINUTE: "1000",
            GEMINI_API_KEY: "test-gemini-key",
            ANTHROPIC_API_KEY: "test-anthropic-key",
            AI_RATE_LIMIT_PER_MINUTE: "1000",
          },
        },
      }),
    ],
    test: {
      setupFiles: ["./test/setup.ts"],
      fileParallelism: false,
    },
  };
});
