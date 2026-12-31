import json
import re
from pathlib import Path
from typing import Any


CATALOG_PATH = Path("src/features/prompts/data/prompt-elements.json")
PROMPT_ID_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$", re.IGNORECASE)


def load_catalog(project_root: Path) -> list[dict[str, Any]]:
    catalog_path = project_root / CATALOG_PATH
    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    except FileNotFoundError as error:
        raise ValueError(f"Prompt catalog not found: {catalog_path}") from error

    if not isinstance(catalog, list):
        raise ValueError("Prompt catalog must be a JSON array")

    seen_ids: set[str] = set()
    for prompt in catalog:
        if (
            not isinstance(prompt, dict)
            or not isinstance(prompt.get("id"), str)
            or not PROMPT_ID_PATTERN.fullmatch(prompt["id"])
            or not isinstance(prompt.get("name"), str)
            or not isinstance(prompt.get("category"), str)
            or not isinstance(prompt.get("tags"), list)
            or any(not isinstance(tag, str) for tag in prompt["tags"])
        ):
            raise ValueError("Prompt catalog contains an invalid prompt")
        if prompt["id"] in seen_ids:
            raise ValueError(f"Prompt catalog contains duplicate ID: {prompt['id']}")
        seen_ids.add(prompt["id"])

    return catalog