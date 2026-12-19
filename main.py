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


@app.command("script-schema")
def script_schema() -> None:
    """Print the JSON format accepted by `faceless --script-file` (with an example)."""
    import json
    example = {
        "product": {"product_name": "Skintific 5X Ceramide Moisturizer", "category": "moisturizer",
                    "product_image_url": "https://example.com/product.jpg",
                    "affiliate_link": "https://shop.tiktok.com/..."},
        "seo": {"caption": "Review jujur moisturizer ceramide, worth it gak?",
                "hashtags": ["#fyp", "#racuntiktok", "#moisturizer", "#skincareroutine", "#skintific"]},
        "variations": [{
            "variation_id": "A", "title": "Negative hook", "hook_formula": "negative_hook",
            "segments": [
                {"start_sec": 0, "end_sec": 3, "segment_role": "hook", "narration": "Jangan beli moisturizer ini dulu.",
                 "visual_type": "stock_footage", "stock_search_query": "woman looking in mirror",
                 "on_screen_text": "Jangan beli dulu!", "sfx_type": "dramatic_boom", "text_style": "big_center"},
                {"start_sec": 3, "end_sec": 9, "segment_role": "solution", "narration": "...",
                 "visual_type": "ai_generated", "kling_prompt": "", "on_screen_text": "..."},
                {"start_sec": 9, "end_sec": 14, "segment_role": "cta", "narration": "Cek keranjang kuning!",
                 "visual_type": "info_overlay", "on_screen_text": "Keranjang kuning!", "sfx_type": "cash_register"}]}],
    }
    console.print_json(json.dumps(example))
    console.print("[dim]visual_type: stock_footage | ai_generated | info_overlay | product_screenshot | mixed\n"
                  "hook_formula: bold_statement | curiosity_gap | social_proof | pattern_interrupt | negative_hook | "
                  "before_after\nsfx_type: dramatic_boom | whoosh | splash | ding | cash_register | error_buzz | "
                  "magical_chime | notification | none[/]")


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
