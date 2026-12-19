#!/usr/bin/env node
// Usage: npm run pair -- --name "My iPhone" [--role viewer]
import { adminPost, parseArgs } from "./_admin.mjs";

const args = parseArgs(process.argv.slice(2));
const role = args.role === "viewer" ? "viewer" : "owner";
const body = { role };
if (typeof args.name === "string") body.name = args.name;
const r = await adminPost("/v1/admin/pairing-codes", body);
console.log(`Pairing code (${r.role}${body.name ? `, ${body.name}` : ""}): ${r.code}`);
console.log(`Expires at ${r.expiresAt} (one-time use). Enter it in the app.`);
