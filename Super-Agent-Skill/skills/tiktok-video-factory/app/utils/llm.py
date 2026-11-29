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


def llm_available() -> bool:
    """True when an LLM key is configured (local endpoints like Ollama accept any non-empty key)."""
    s = get_settings()
    key = (s.openai_api_key or "").strip()
    return bool(key) and key not in {"your-api-key-here", "sk-..."}


def ask_structured(system: str, user: str, schema, temperature: float | None = None):
    """Return a pydantic `schema` instance from the LLM, or None if no LLM / the call fails."""
    import logging
    if not llm_available():
        return None
    try:
        llm = get_llm(temperature=temperature).with_structured_output(schema, method="function_calling")
        return llm.invoke([("system", system), ("user", user)])
    except Exception as e:  # noqa: BLE001 - callers fall back to templates
        logging.getLogger(__name__).warning("LLM call failed (%s); using template fallback", e)
        return None
