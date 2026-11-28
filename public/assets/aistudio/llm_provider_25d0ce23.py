import httpx
from app.config import settings


async def generate_llm_text(system_prompt: str, user_prompt: str) -> tuple[str | None, int, str]:
    """
    Calls configurable LLM provider (openai | gemini | anthropic) if API key is configured.
    Returns (text_or_none_if_mock, total_tokens, model_used).
    """
    provider = settings.LLM_PROVIDER
    api_key = settings.LLM_API_KEY

    if provider == "mock" or not api_key:
        return None, 0, "vsw-deterministic-mock"

    async with httpx.AsyncClient(timeout=20.0) as client:
        if provider == "openai":
            res = await client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}"},
                json={
                    "model": settings.LLM_MODEL or "gpt-4o-mini",
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                    "temperature": 0.2,
                },
            )
            res.raise_for_status()
            data = res.json()
            text = data["choices"][0]["message"]["content"]
            tokens = int(data.get("usage", {}).get("total_tokens", 0))
            return text, tokens, settings.LLM_MODEL or "gpt-4o-mini"

        if provider == "gemini":
            model = settings.LLM_MODEL or "gemini-2.5-flash"
            res = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}",
                json={
                    "systemInstruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
                    "generationConfig": {"temperature": 0.2},
                },
            )
            res.raise_for_status()
            data = res.json()
            text = data["candidates"][0]["content"]["parts"][0]["text"]
            tokens = int(data.get("usageMetadata", {}).get("totalTokenCount", 0))
            return text, tokens, model

        if provider == "anthropic":
            model = settings.LLM_MODEL or "claude-3-5-sonnet-latest"
            res = await client.post(
                "https://api.anthropic.com/v1/messages",
                headers={
                    "x-api-key": api_key,
                    "anthropic-version": "2023-06-01",
                },
                json={
                    "model": model,
                    "max_tokens": 1024,
                    "system": system_prompt,
                    "messages": [{"role": "user", "content": user_prompt}],
                },
            )
            res.raise_for_status()
            data = res.json()
            text = data["content"][0]["text"]
            usage = data.get("usage", {})
            tokens = int(usage.get("input_tokens", 0)) + int(usage.get("output_tokens", 0))
            return text, tokens, model

    return None, 0, "vsw-deterministic-mock"
