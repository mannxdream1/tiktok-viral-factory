"""
TikTok Viral Factory - LLM Utilities

Provides a single ChatOpenAI-compatible model instance
that reads base_url + api_key from .env.
"""
from __future__ import annotations

from pydantic import SecretStr
from langchain_openai import ChatOpenAI
from config.settings import get_settings

_model: ChatOpenAI | None = None


def get_llm(temperature: float | None = None, model: str | None = None) -> ChatOpenAI:
    """Get a cached ChatOpenAI instance.

    Uses OPENAI_BASE_URL + OPENAI_API_KEY from .env,
    so it works with any OpenAI-compatible provider:
    OpenAI, Ollama, Groq, OpenRouter, Together AI, etc.
    """
    global _model
    if _model is not None and temperature is None and model is None:
        return _model

    s = get_settings()
    instance = ChatOpenAI(
        base_url=s.openai_base_url,
        api_key=SecretStr(s.openai_api_key),
        model=model or s.llm_model,
        temperature=temperature if temperature is not None else s.llm_temperature,
    )

    if temperature is None and model is None:
        _model = instance

    return instance
