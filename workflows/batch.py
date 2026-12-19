"""Batch pipeline: many products from a JSON file.

python -m workflows.batch --input products.json --count 10

products.json: ["Product name", "https://shop.tiktok.com/...", {"product": "...", "audience": "..."}]
"""
from __future__ import annotations

import json
from pathlib import Path

import typer

from agents.supervisor import run_pipeline
from models.schemas import ContentRequest, PipelineType
from tools.tracking import budget_left, load_dedup, save_dedup
from workflows._common import console, print_capabilities, setup_logging

app = typer.Typer(add_completion=False, help=__doc__)


def load_items(path: Path) -> list[dict]:
    raw = json.loads(path.read_text(encoding="utf-8"))
    items = []
    for x in raw if isinstance(raw, list) else raw.get("products", []):
        items.append({"product": x} if isinstance(x, str) else x)
    return [i for i in items if i.get("product")]


@app.command()
def main(
    input: Path = typer.Option(..., "--input", "-i", exists=True, help="JSON list of products"),
    count: int = typer.Option(10, help="Max products to process"),
    variations: int = typer.Option(1, min=1, max=3, help="Variations rendered per product"),
    skip_used: bool = typer.Option(True, help="Skip products already made in earlier runs"),
) -> None:
    setup_logging()
    console.rule("[bold magenta]TikTok Viral Factory · batch")
    print_capabilities()
    dedup = load_dedup()
    items = [i for i in load_items(input) if not (skip_used and i["product"] in dedup.used_product_ids)][:count]
    done = failed = 0
    for n, item in enumerate(items, 1):
        if budget_left() <= 0:
            console.print("[red]Monthly budget reached - stopping.[/]")
            break
        console.rule(f"{n}/{len(items)} · {item['product']}")
        req = ContentRequest(command="batch", product=item["product"], niche=item.get("niche", "beauty_skincare"),
                             target_audience=item.get("audience", "cewek 18-25"), pipeline=PipelineType.BATCH)
        try:
            state = run_pipeline(req, variations=variations, progress=lambda m: console.print(f"[cyan]→[/] {m}"))
        except Exception as e:  # noqa: BLE001 - keep the batch going
            console.print(f"[red]✗ {e}[/]")
            failed += 1
            continue
        for pkg in state.publish_packages:
            console.print(f"[green]✓[/] {pkg.video.video_path}")
        if state.publish_packages:
            done += 1
            dedup = load_dedup()
            dedup.used_product_ids.append(item["product"])
            save_dedup(dedup)
        else:
            failed += 1
    console.print(f"\nDone: {done} ok, {failed} failed")
    if failed and not done:
        raise typer.Exit(1)


if __name__ == "__main__":
    app()
