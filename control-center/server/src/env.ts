export interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  ADMIN_BOOTSTRAP_SECRET?: string;
  EXPO_ACCESS_TOKEN?: string;
  APP_VERSION?: string;
  ALLOWED_ORIGINS?: string;
  RATE_LIMIT_PER_MINUTE?: string;
  PUSH_UPDATES?: string;
  GEMINI_API_KEY?: string;
  OPENROUTER_API_KEY?: string;
  GROQ_API_KEY?: string;
  GITHUB_MODELS_TOKEN?: string;
  OPENAI_API_KEY?: string;
  ANTHROPIC_API_KEY?: string;
  AI_RATE_LIMIT_PER_MINUTE?: string;
}

declare global {
  // Lets `cloudflare:test`'s `env` be typed in tests.
  namespace Cloudflare {
    interface Env {
      DB: D1Database;
      JWT_SECRET: string;
      ADMIN_BOOTSTRAP_SECRET?: string;
      EXPO_ACCESS_TOKEN?: string;
      APP_VERSION?: string;
      ALLOWED_ORIGINS?: string;
      RATE_LIMIT_PER_MINUTE?: string;
      PUSH_UPDATES?: string;
      GEMINI_API_KEY?: string;
      OPENROUTER_API_KEY?: string;
      GROQ_API_KEY?: string;
      GITHUB_MODELS_TOKEN?: string;
      OPENAI_API_KEY?: string;
      ANTHROPIC_API_KEY?: string;
      AI_RATE_LIMIT_PER_MINUTE?: string;
    }
  }
}

export type Role = "owner" | "viewer";

export type UserPrincipal = {
  kind: "user";
  role: Role;
  userId: string;
  sessionId: string;
  scopes: string[];
};

export type AgentPrincipal = {
  kind: "agent";
  agentId: string;
  team: "studio" | "tech" | "core";
  enabled: boolean;
  tokenId: string;
  scopes: string[];
};

export type Principal = UserPrincipal | AgentPrincipal;

export type AppEnv = {
  Bindings: Env;
  Variables: { principal: Principal };
};
