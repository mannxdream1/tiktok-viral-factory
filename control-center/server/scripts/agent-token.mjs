#!/usr/bin/env node
// Usage: npm run agent-token -- --agent ops-commander
// Issuing a new token revokes the agent's previous token(s).
import { adminPost, parseArgs } from "./_admin.mjs";

const args = parseArgs(process.argv.slice(2));
if (typeof args.agent !== "string") {
  console.error('Usage: npm run agent-token -- --agent <agent-id>');
  process.exit(2);
}
const r = await adminPost("/v1/admin/agent-tokens", { agentId: args.agent });
console.log(`Agent token for ${r.agentId} (shown once; store it in the agent's secret store):`);
console.log(r.token);
