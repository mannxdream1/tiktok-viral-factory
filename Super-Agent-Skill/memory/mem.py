#!/usr/bin/env python3
"""mem: the assistant's memory in PostgreSQL / Supabase (schema in supabase/migrations/).

Connection: MX_DB_URL (default postgresql://postgres@127.0.0.1:54322/postgres, Supabase's local port).
  remember <kind> <title> <body> [--tags a,b] [--importance 1-5] [--source who]   (updates if kind+title exists)
  recall <query> [--kind K] [--limit N]        full-text + fuzzy search
  list [--kind K]                              newest first
  forget <kind> <title>                        archive (kept in history)
  task <title> [--detail D] [--status S] [--project P]   add or update a task
  tasks [--status S]                           open, waiting_on_owner, blocked, done
  brief                                        start-of-session summary: key memories + open tasks
  export <file.sql> / import <file.sql>        portable backup (data only)
kinds: fact preference decision lesson project artifact note
"""
import argparse, os, signal, subprocess, sys
signal.signal(signal.SIGPIPE, signal.SIG_DFL)  # quiet when output is piped into head

DB = os.environ.get("MX_DB_URL", "postgresql://postgres@127.0.0.1:54322/postgres")

def psql(sql, **vars):
    """Run SQL with psql variables (:'name' quoting) so values are never spliced into the SQL text."""
    cmd = ["psql", DB, "-X", "-q", "-A", "-F", "\t", "-t", "-v", "ON_ERROR_STOP=1"]
    for k, v in vars.items():
        cmd += ["-v", f"{k}={'' if v is None else v}"]
    r = subprocess.run(cmd, input=sql, capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"mem: database error: {r.stderr.strip()}")
    return [line.split("\t") for line in r.stdout.splitlines() if line]

def show(rows, cols):
    for r in rows:
        print(" | ".join(f"{c}={v}" for c, v in zip(cols, r) if v))

def main(argv=None):
    ap = argparse.ArgumentParser(prog="mem", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest="cmd", required=True)
    r = sp.add_parser("remember"); r.add_argument("kind"); r.add_argument("title"); r.add_argument("body")
    r.add_argument("--tags", default=""); r.add_argument("--importance", type=int, default=3); r.add_argument("--source", default="assistant")
    q = sp.add_parser("recall"); q.add_argument("query"); q.add_argument("--kind"); q.add_argument("--limit", type=int, default=8)
    l = sp.add_parser("list"); l.add_argument("--kind")
    f = sp.add_parser("forget"); f.add_argument("kind"); f.add_argument("title")
    t = sp.add_parser("task"); t.add_argument("title"); t.add_argument("--detail"); t.add_argument("--status"); t.add_argument("--project")
    ts = sp.add_parser("tasks"); ts.add_argument("--status")
    sp.add_parser("brief")
    e = sp.add_parser("export"); e.add_argument("file")
    i = sp.add_parser("import"); i.add_argument("file")
    a = ap.parse_args(argv)

    if a.cmd == "remember":
        rows = psql("""insert into memory.memories(kind,title,body,tags,importance,source)
          values (:'kind', :'title', :'body', coalesce(string_to_array(nullif(:'tags',''), ','), '{}'), :'imp'::smallint, :'src')
          on conflict (kind,title) do update set body=excluded.body, tags=excluded.tags, importance=excluded.importance,
            source=excluded.source, archived=false returning (xmax = 0)::text;""",
          kind=a.kind, title=a.title, body=a.body, tags=a.tags, imp=a.importance, src=a.source)
        print(("saved" if rows and rows[0][0] == "true" else "updated") + f": [{a.kind}] {a.title}")
    elif a.cmd == "recall":
        rows = psql("""select kind, title, body, array_to_string(tags, ','), importance from memory.memories
          where not archived and (:'kind' = '' or kind = :'kind')
            and (fts @@ websearch_to_tsquery('simple', :'q') or title % :'q' or body ilike '%' || :'q' || '%')
          order by ts_rank(fts, websearch_to_tsquery('simple', :'q')) desc, similarity(title, :'q') desc, importance desc
          limit :lim;""", q=a.query, kind=a.kind or "", lim=a.limit)
        show(rows, ["kind", "title", "body", "tags", "importance"]) if rows else print("nothing found")
    elif a.cmd == "list":
        show(psql("""select kind, title, importance, to_char(updated_at,'YYYY-MM-DD') from memory.memories
          where not archived and (:'kind' = '' or kind = :'kind') order by updated_at desc;""", kind=a.kind or ""),
             ["kind", "title", "importance", "updated"])
    elif a.cmd == "forget":
        n = psql("update memory.memories set archived=true where kind=:'kind' and title=:'title' returning 1;", kind=a.kind, title=a.title)
        print("archived" if n else "not found")
    elif a.cmd == "task":
        psql("""insert into memory.tasks(title, detail, status, project) values (:'title', coalesce(nullif(:'d',''),''),
            coalesce(nullif(:'s',''),'open'), nullif(:'p',''))
          on conflict (title) do update set detail = coalesce(nullif(:'d',''), memory.tasks.detail),
            status = coalesce(nullif(:'s',''), memory.tasks.status), project = coalesce(nullif(:'p',''), memory.tasks.project),
            done_at = case when coalesce(nullif(:'s',''), memory.tasks.status) = 'done' then now() end;""",
             title=a.title, d=a.detail or "", s=a.status or "", p=a.project or "")
        print(f"task: {a.title}" + (f" -> {a.status}" if a.status else ""))
    elif a.cmd == "tasks":
        show(psql("""select status, title, project, detail from memory.tasks where (:'s' = '' and status <> 'done') or status = :'s'
          order by case status when 'waiting_on_owner' then 0 when 'blocked' then 1 when 'open' then 2 else 3 end, updated_at desc;""",
             s=a.status or ""), ["status", "title", "project", "detail"])
    elif a.cmd == "brief":
        print("== Key memories"); show(psql("""select kind, title, body from memory.memories where not archived and importance >= 4
          order by importance desc, updated_at desc limit 25;"""), ["kind", "title", "body"])
        print("\n== Open tasks"); show(psql("""select status, title, detail from memory.tasks where status <> 'done'
          order by case status when 'waiting_on_owner' then 0 when 'blocked' then 1 else 2 end, updated_at desc;"""), ["status", "title", "detail"])
    elif a.cmd == "export":
        url = DB
        r = subprocess.run(["pg_dump", url, "--data-only", "--schema=memory", "--inserts", "--no-owner", "-f", a.file], capture_output=True, text=True)
        sys.exit(f"mem: {r.stderr}") if r.returncode else print(f"exported to {a.file}")
    elif a.cmd == "import":
        r = subprocess.run(["psql", DB, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", "set session_replication_role = replica;", "-f", a.file],
                           capture_output=True, text=True)
        sys.exit(f"mem: {r.stderr}") if r.returncode else print(f"imported {a.file}")

if __name__ == "__main__":
    main()
