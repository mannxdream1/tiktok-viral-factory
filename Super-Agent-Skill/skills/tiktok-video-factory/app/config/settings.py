"""
TikTok Viral Factory - Application Settings
"""
from __future__ import annotations

from typing import Any
from pydantic import Field
from pydantic_settings import BaseSettings
from functools import lru_cache
from pathlib import Path


class Settings(BaseSettings):
    """All config loaded from .env file."""

    # ── LLM ──
    openai_base_url: str = "https://api.openai.com/v1"
    openai_api_key: str = ""
    llm_model: str = "gpt-4o-mini"
    llm_temperature: float = 0.7

    # ── MCP ──
    mcp_servers: str = ""  # "name|transport|url, name2|stdio|cmd"

    # ── Stock Footage ──
    pexels_api_key: str = ""
    pixabay_api_key: str = ""

    # ── AI Video Generation (Kling via fal.ai) ──
    fal_key: str = ""
    kling_model: str = "fal-ai/kling-video/v2.5-turbo/pro/image-to-video"
    kling_default_duration: int = 5
    kling_max_retries: int = 2  # retry if generation looks bad

    # ── TikTok API ──
    tiktok_client_key: str = ""
    tiktok_client_secret: str = ""
    tiktok_redirect_uri: str = "http://localhost:8080/callback"

    # ── AI Image Gen (optional fallback) ──
    ai_image_api_url: str = ""
    ai_image_api_key: str = ""
    ai_image_model: str = "dall-e-3"

    # ── Video ──
    ffmpeg_path: str = "ffmpeg"
    video_width: int = 1080
    video_height: int = 1920
    video_fps: int = 30

    # ── TTS (ElevenLabs) ──
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id: str = "pNInz6obpgDQGcFmaJgB"  # Adam (natural Indonesian)
    elevenlabs_model: str = "eleven_multilingual_v2"

    # ── Whisper ──
    whisper_model: str = "small"
    whisper_use_gpu: bool = False

    # ── Font ──
    subtitle_font_path: str = ""  # Path to .ttf font file (Indonesian-supporting)
    subtitle_font_size: int = 48
    subtitle_color: str = "white"
    subtitle_border_color: str = "black"

    # ── Cost Tracking ──
    monthly_budget_usd: float = 50.0  # warn when approaching limit

    # ── Output ──
    output_dir: str = "./output"
    log_level: str = "INFO"

    # ── Properties ──

    @property
    def output_path(self) -> Path:
        p = Path(self.output_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def has_tiktok_api(self) -> bool:
        return bool(self.tiktok_client_key and self.tiktok_client_secret)

    @property
    def has_pexels(self) -> bool:
        return bool(self.pexels_api_key)

    @property
    def has_pixabay(self) -> bool:
        return bool(self.pixabay_api_key)

    @property
    def has_fal(self) -> bool:
        return bool(self.fal_key)

    @property
    def has_elevenlabs(self) -> bool:
        return bool(self.elevenlabs_api_key)

    @property
    def has_image_api(self) -> bool:
        return self.has_pexels or self.has_pixabay

    @property
    def has_mcp_servers(self) -> bool:
        return bool(self.mcp_servers.strip())

    def parse_mcp_servers(self) -> list[dict]:
        """Parse MCP_SERVERS env var into structured list.

        Format: "name|transport|url_or_command, name2|stdio|cmd args"
        """
        if not self.mcp_servers.strip():
            return []

        servers = []
        for entry in self.mcp_servers.split(","):
            entry = entry.strip()
            if not entry:
                continue
            parts = entry.split("|", 2)
            if len(parts) != 3:
                continue
            name, transport, target = parts
            server: dict[str, Any] = {"name": name.strip(), "transport": transport.strip()}
            if transport.strip() == "stdio":
                # Split command and args
                cmd_parts = target.strip().split(" ", 1)
                server["command"] = cmd_parts[0]
                args: list[str] = cmd_parts[1].split() if len(cmd_parts) > 1 else []
                server["args"] = args
            else:
                server["url"] = target.strip()
            servers.append(server)
        return servers

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8", "extra": "ignore"}


@lru_cache()
def get_settings() -> Settings:
    return Settings()
