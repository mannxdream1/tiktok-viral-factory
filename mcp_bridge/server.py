"""MCP server: expose the agents as tools (Claude/Codex/Cursor can call them).

python -m mcp_bridge.server                       # stdio (for Claude Code / Claude Desktop)
python -m mcp_bridge.server --transport streamable-http
"""
from __future__ import annotations

import json
from pathlib import Path

from mcp.server.mcpserver import MCPServer

from agents import research, seo, script_writer, strategy
from agents.supervisor import run_pipeline
from models.schemas import ContentRequest, ContentStrategy, ResearchBrief, ScriptVariation

mcp = MCPServer("tiktok-viral-factory",
                instructions="Research TikTok Shop beauty products, write Indonesian scripts, render vertical videos "
                             "and cut clips from long videos. Rendering tools write files under ./output.")


@mcp.tool()
def research_product(query: str, audience: str = "cewek 18-25") -> dict:
    """Research a product (name or TikTok Shop URL) and return a ResearchBrief."""
    return research.run(query, audience=audience).model_dump(mode="json")


@mcp.tool()
def generate_strategy(brief: dict) -> dict:
    """Pick hook formula, angle, posting time and duration for a ResearchBrief."""
    return strategy.run(ResearchBrief.model_validate(brief)).model_dump(mode="json")


@mcp.tool()
def write_script(brief: dict, content_strategy: dict) -> dict:
    """Write 3 timestamped script variations (ScriptPackage)."""
    return script_writer.run(ResearchBrief.model_validate(brief),
                             ContentStrategy.model_validate(content_strategy)).model_dump(mode="json")


@mcp.tool()
def optimize_seo(brief: dict, script: dict) -> dict:
    """Caption + 5 hashtags + keywords for one script variation."""
    return seo.run(ResearchBrief.model_validate(brief), ScriptVariation.model_validate(script)).model_dump(mode="json")


@mcp.tool()
def run_full_pipeline(product: str, audience: str = "cewek 18-25", variations: int = 1,
                      render: bool = True) -> dict:
    """Research → strategy → scripts → SEO → render → upload package. Returns paths of the finished videos."""
    st = run_pipeline(ContentRequest(command="mcp", product=product, target_audience=audience),
                      variations=max(1, min(3, variations)), render=render)
    return {"product": st.research.product.product_name,
            "videos": [p.video.video_path for p in st.publish_packages],
            "caption": st.seo.caption, "hashtags": st.seo.hashtags,
            "scripts": [v.full_narration for v in st.scripts.variations],
            "cost_usd": st.costs.total_cost_usd}


@mcp.tool()
def clip_video(source: str, count: int = 10) -> list[dict]:
    """Cut vertical captioned reels (hook-first, pauses removed, length by content type) from a URL or file."""
    from workflows.clipping import run_clipping
    return run_clipping(source, count)


@mcp.tool()
def list_outputs(limit: int = 20) -> list[str]:
    """List the most recent rendered videos."""
    from config.settings import get_settings
    vids = sorted(Path(get_settings().output_dir).rglob("*.mp4"), key=lambda p: p.stat().st_mtime, reverse=True)
    return [str(p) for p in vids if "work_" not in str(p) and "cache" not in p.parts][:limit]


def main() -> None:
    import argparse
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--transport", choices=["stdio", "sse", "streamable-http"], default="stdio")
    args = ap.parse_args()
    mcp.run(transport=args.transport)


if __name__ == "__main__":
    main()
