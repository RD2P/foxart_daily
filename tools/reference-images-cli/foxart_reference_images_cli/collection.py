from dataclasses import dataclass
from queue import Empty, Queue
from threading import Lock
from typing import Any, Callable
from concurrent.futures import ThreadPoolExecutor

from .storage import ImageStore
from .wikimedia import Candidate, WikimediaClient, WikimediaDeferredError


@dataclass(frozen=True)
class PromptTarget:
    prompt_id: str
    name: str
    needed: int
    existing_sources: frozenset[str]


@dataclass(frozen=True)
class PromptResult:
    prompt_id: str
    saved: int
    needed: int
    error: str | None = None


def build_targets(
    catalog: list[dict[str, Any]],
    metadata: dict[str, Any],
    target_count: int,
    prompt_id: str | None = None,
    limit_prompts: int | None = None,
    max_images: int | None = None,
) -> list[PromptTarget]:
    selected = catalog
    if prompt_id:
        selected = [prompt for prompt in catalog if prompt["id"] == prompt_id]
        if not selected:
            raise ValueError(f"Unknown prompt ID: {prompt_id}")

    targets = []
    remaining_cap = max_images
    for prompt in selected:
        images = metadata.get(prompt["id"], {}).get("images", [])
        needed = max(0, target_count - len(images))
        if remaining_cap is not None:
            needed = min(needed, remaining_cap)
        if needed:
            targets.append(PromptTarget(
                prompt_id=prompt["id"],
                name=prompt["name"],
                needed=needed,
                existing_sources=frozenset(image["sourceUrl"] for image in images),
            ))
            if remaining_cap is not None:
                remaining_cap -= needed
            if limit_prompts is not None and len(targets) >= limit_prompts:
                break
        if remaining_cap == 0:
            break
    return targets


def collect_targets(
    targets: list[PromptTarget],
    client: WikimediaClient,
    store: ImageStore,
    workers: int,
    on_status: Callable[[int, str, str], None],
    on_saved: Callable[[], None],
) -> list[PromptResult]:
    queue: Queue[PromptTarget] = Queue()
    for target in targets:
        queue.put(target)
    results: list[PromptResult] = []
    results_lock = Lock()

    def worker(worker_id: int) -> None:
        while True:
            try:
                target = queue.get_nowait()
            except Empty:
                return
            try:
                result = _collect_prompt(target, worker_id, client, store, on_status, on_saved)
                with results_lock:
                    results.append(result)
            finally:
                queue.task_done()

    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = [executor.submit(worker, worker_id) for worker_id in range(workers)]
        for future in futures:
            future.result()
    return sorted(results, key=lambda result: next(
        index for index, target in enumerate(targets) if target.prompt_id == result.prompt_id
    ))


def _collect_prompt(
    target: PromptTarget,
    worker_id: int,
    client: WikimediaClient,
    store: ImageStore,
    on_status: Callable[[int, str, str], None],
    on_saved: Callable[[], None],
) -> PromptResult:
    saved = 0
    seen_sources = set(target.existing_sources)
    offset = 0
    last_error = None
    while saved < target.needed:
        storage_failed = False
        deferred = False
        on_status(worker_id, target.name, "Searching Commons")
        try:
            page = client.search(
                target.name,
                offset,
                lambda message: on_status(worker_id, target.name, message),
            )
        except WikimediaDeferredError as error:
            last_error = str(error)
            deferred = True
            on_status(worker_id, target.name, f"Deferred: {error}")
            break
        except Exception as error:
            last_error = str(error)
            break

        for candidate in page.candidates:
            if saved >= target.needed:
                break
            if candidate.url in seen_sources:
                continue
            seen_sources.add(candidate.url)
            on_status(worker_id, target.name, f"Downloading {candidate.title}")
            try:
                webp_data = client.download(
                    candidate,
                    lambda message: on_status(worker_id, target.name, message),
                )
            except Exception as error:
                last_error = str(error)
                if isinstance(error, WikimediaDeferredError):
                    deferred = True
                    on_status(worker_id, target.name, f"Deferred: {error}")
                    break
                on_status(worker_id, target.name, f"Skipped image: {error}")
                continue
            try:
                image = store.save_image(
                    target.prompt_id,
                    candidate.url,
                    candidate.title.removeprefix("File:"),
                    webp_data,
                )
            except Exception as error:
                last_error = str(error)
                storage_failed = True
                break
            if image:
                saved += 1
                on_saved()

        if saved >= target.needed:
            break
        if storage_failed:
            break
        if deferred:
            break
        if page.next_offset is None or page.next_offset <= offset:
            break
        offset = page.next_offset

    error = None
    if saved < target.needed:
        error = last_error or f"Only found {saved} of {target.needed} requested images"
    if deferred:
        final_status = "Deferred: retry later"
    else:
        final_status = "Complete" if error is None else "Needs follow-up"
    on_status(worker_id, target.name, final_status)
    return PromptResult(target.prompt_id, saved, target.needed, error)