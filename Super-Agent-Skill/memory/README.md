# Memory

MmannXdream's long-term memory: facts, preferences, decisions, lessons, projects and open tasks. It has full-text search and an append-only history.

| File | What |
|---|---|
| `start.sh` | Starts PostgreSQL on port 54322 (Supabase's local port), applies the migration, restores the latest backup into a fresh database, and prints the brief. Data lives in `~/.mx-memory`. |
| `mem.py` | The CLI: `remember`, `recall`, `list`, `forget`, `task`, `tasks`, `brief`, `export`, `import`. |
| `supabase/migrations/` | The schema, as a Supabase migration. RLS is on with no public policies. |
| `backup/` | SQL exports, newest last. `start.sh` restores the latest one. |
| `seed.sh` | The initial memories, readable as a script. |

**Run it:** `bash memory/start.sh`, then for example `python3 memory/mem.py recall "pilot"`.

**On Supabase:** with Docker, `npx supabase start`; for a free hosted project, `npx supabase db push`. Then `MX_DB_URL=<connection string> python3 memory/mem.py import memory/backup/<latest>.sql`.

**Save a new backup:** `python3 memory/mem.py export memory/backup/memory-$(date -u +%Y%m%d).sql`, then commit it.

Backups are plain text, so anyone who can read this repository can read them. Never store passwords, keys or private messages in memory.
