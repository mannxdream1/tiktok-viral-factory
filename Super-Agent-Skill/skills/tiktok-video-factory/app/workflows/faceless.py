"""Faceless pipeline: product (URL or name) → 1-3 ready-to-post TikTok videos.

python -m workflows.faceless --product-url "https://shop.tiktok.com/..."
python -m workflows.faceless --product "Skintific 5X Ceramide Moisturizer"
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Optional

import typer

from agents.supervisor import run_pipeline
from models.schemas import ContentRequest, PipelineType
from workflows._common import console, print_capabilities, setup_logging

app = typer.Typer(add_completion=False, help=__doc__)


def load_preset(path: Path) -> dict:
    """Load a hand/Claude-written script file: {"product": {...}, "variations": [...], "seo": {...}}."""
    from models.schemas import ProductData, ScriptPackage, SEOPackage
    raw = json.loads(path.read_text(encoding="utf-8"))
    pkg = ScriptPackage.model_validate({"variations": raw["variations"]})
    for v in pkg.variations:
        v.full_narration = " ".join(s.narration.strip() for s in v.segments if s.narration.strip())
    if not pkg.variations or not all(v.segments for v in pkg.variations):
        raise typer.BadParameter("script file needs at least one variation with segments")
    out = {"scripts": pkg}
    if raw.get("seo"):
        out["seo"] = SEOPackage.model_validate(raw["seo"])
    if raw.get("product"):
        out["product"] = ProductData.model_validate(raw["product"])
    return out


@app.command()
def main(
    product_url: Optional[str] = typer.Option(None, "--product-url", help="TikTok Shop / marketplace product URL"),
    product: Optional[str] = typer.Option(None, "--product", "-p", help="Product name (if no URL)"),
    audience: str = typer.Option("cewek 18-25", help="Target audience"),
    niche: str = typer.Option("beauty_skincare"),
    variations: int = typer.Option(3, min=1, max=3, help="How many script variations to render"),
    script_only: bool = typer.Option(False, "--script-only", help="Research + scripts + SEO, no rendering"),
    script_file: Optional[Path] = typer.Option(None, "--script-file", exists=True,
                                               help="JSON with your own scripts (see `python main.py script-schema`)"),
) -> None:
    setup_logging()
    target = product_url or product
    if not target and not script_file:
        raise typer.BadParameter("Give --product-url, --product or --script-file")
    console.rule("[bold magenta]TikTok Viral Factory · faceless")
    print_capabilities()
    preset = load_preset(script_file) if script_file else None
    if preset and not target:
        target = preset["product"].product_name if preset.get("product") else None
    req = ContentRequest(command="faceless", product=target, niche=niche, target_audience=audience,
                         pipeline=PipelineType.FACELESS)
    state = run_pipeline(req, variations=variations, render=not script_only,
                         progress=lambda m: console.print(f"[cyan]→[/] {m}"), preset=preset)
    console.rule("Result")
    console.print(f"Product: [bold]{state.research.product.product_name}[/]  ·  hook: {state.strategy.hook_formula.value}")
    for v in state.scripts.variations:
        console.print(f"\n[bold]Variation {v.variation_id}[/] — {v.title}\n[dim]{v.full_narration}[/]")
    for pkg in state.publish_packages:
        console.print(f"[green]✓[/] {pkg.video.video_path}  ({pkg.video.duration_seconds:.1f}s, "
                      f"post at {pkg.scheduled_time})")
    if state.seo.caption:
        console.print(f"\nCaption: {state.seo.caption}\n{' '.join(state.seo.hashtags)}")
    console.print(f"\nRun cost: ${state.costs.total_cost_usd:.2f}")
    if not script_only and not state.publish_packages:
        raise typer.Exit(1)


if __name__ == "__main__":
    app()
