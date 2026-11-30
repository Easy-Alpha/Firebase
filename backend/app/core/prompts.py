from functools import lru_cache

from app.core.config import BASE_DIR


def load_prompt(filename: str) -> str:
    path = BASE_DIR / filename
    if not path.exists():
        path = BASE_DIR / "prompts" / filename
    return path.read_text(encoding="utf-8")


@lru_cache
def get_system_prompt(market: str | None = None) -> str:
    if market in {"cex", "dex"}:
        screener_prompt = "screener-crypto.md"
    elif market in {"coin", "monad", "solana", "near"}:
        screener_prompt = "screener-coin.md"
    else:
        screener_prompt = "screener.md"
    return load_prompt("screener-system.md") + "\n" + load_prompt(screener_prompt)
