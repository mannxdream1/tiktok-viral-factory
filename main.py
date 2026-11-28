"""Single entry point: `python main.py <command> ...` (same as the `python -m workflows.*` commands).

  python main.py faceless --product "Skintific 5X Ceramide"
  python main.py clipping --source "https://youtube.com/watch?v=..."
  python main.py batch --input products.json
  python main.py analytics
  python main.py doctor
  python main.py mcp-server
"""
from __future__ import annotations

import typer

from workflows import batch, clipping, faceless
from workflows._common import capability_report, console

app = typer.Typer(add_completion=False, help=__doc__, no_args_is_help=True)
app.command("faceless", help="Product → ready-to-post videos")(faceless.main)
app.command("clipping", help="Long video → vertical captioned clips")(clipping.main)
app.command("batch", help="Many products from a JSON file")(batch.main)


@app.command()
def analytics() -> None:
    """Summarize stats you logged in output/state/stats.csv."""
    from agents.analytics import run, stats_file
    rep = run()
    console.print_json(rep.model_dump_json())
    console.print(f"[dim]Stats file: {stats_file()}[/]")


@app.command()
def doctor() -> None:
    """Show which integrations are configured."""
    failed = False
    for name, ok, note in capability_report():
        console.print(f"{'[green]✓' if ok else '[yellow]–'}[/] {name}" + ("" if ok else f" [dim]({note})[/]"))
        failed |= (not ok and note == "required")
    raise typer.Exit(1 if failed else 0)


@app.command("mcp-server")
def mcp_server(transport: str = typer.Option("stdio")) -> None:
    """Run the MCP server exposing the agents as tools."""
    from mcp_bridge.server import mcp
    mcp.run(transport=transport)


if __name__ == "__main__":
    app()
