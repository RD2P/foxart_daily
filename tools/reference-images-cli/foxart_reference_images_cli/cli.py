import argparse
from pathlib import Path

from rich.console import Console
from rich.progress import BarColumn, Progress, SpinnerColumn, TaskProgressColumn, TextColumn, TimeElapsedColumn, TimeRemainingColumn
from rich.table import Table

from .catalog import load_catalog
from .collection import build_targets, collect_targets
from .storage import CollectionLock, ImageStore
from .wikimedia import DEFAULT_MAX_RETRY_WAIT, WikimediaClient


def create_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Search Wikimedia Commons and fill Foxart Daily reference-image slots."
    )
    parser.add_argument("--project-root", type=Path, default=Path.cwd())
    parser.add_argument("--target-count", type=int, default=2, help="images to keep per prompt (default: 2)")
    parser.add_argument("--workers", type=int, default=3, help="parallel prompt workers (default: 3)")
    parser.add_argument(
        "--request-interval",
        type=float,
        default=1.0,
        help="minimum seconds between outbound requests (default: 1)",
    )
    parser.add_argument(
        "--max-retry-wait",
        type=float,
        default=DEFAULT_MAX_RETRY_WAIT,
        help="defer a prompt instead of waiting longer than this (seconds; default: 60)",
    )
    parser.add_argument("--prompt-id", help="only collect images for this prompt ID")
    parser.add_argument("--limit-prompts", type=int, help="stop after this many prompts needing images")
    parser.add_argument("--max-images", type=int, help="cap successful downloads in this run")
    parser.add_argument("--dry-run", action="store_true", help="show missing image counts without making requests")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = create_parser()
    args = parser.parse_args(argv)
    if args.target_count < 1:
        parser.error("--target-count must be at least 1")
    if args.workers < 1:
        parser.error("--workers must be at least 1")
    if args.request_interval < 0:
        parser.error("--request-interval cannot be negative")
    if args.max_retry_wait < 0:
        parser.error("--max-retry-wait cannot be negative")
    if args.limit_prompts is not None and args.limit_prompts < 1:
        parser.error("--limit-prompts must be at least 1")
    if args.max_images is not None and args.max_images < 1:
        parser.error("--max-images must be at least 1")

    console = Console(stderr=True)
    project_root = args.project_root.resolve()
    try:
        catalog = load_catalog(project_root)
        store = ImageStore(project_root)
        metadata = store.read_metadata()
        targets = build_targets(
            catalog,
            metadata,
            args.target_count,
            args.prompt_id,
            args.limit_prompts,
            args.max_images,
        )
    except (OSError, ValueError) as error:
        console.print(f"[red]Cannot start collection:[/red] {error}")
        return 2

    total = sum(target.needed for target in targets)
    if args.dry_run:
        _print_plan(console, targets, args.target_count)
        return 0
    if not total:
        console.print(f"All selected prompts already have {args.target_count} images.")
        return 0

    console.print(f"Collecting {total} image(s) across {len(targets)} prompt(s) into {project_root}")
    client = WikimediaClient(
        request_interval=args.request_interval,
        max_retry_wait=args.max_retry_wait,
    )
    try:
        with CollectionLock(project_root):
            with Progress(
                SpinnerColumn(),
                TextColumn("{task.description}", markup=False),
                BarColumn(),
                TaskProgressColumn(),
                TimeElapsedColumn(),
                TimeRemainingColumn(),
                console=console,
                refresh_per_second=5,
            ) as progress:
                overall_task = progress.add_task("Images saved", total=total)
                worker_tasks = [
                    progress.add_task(f"Worker {worker_id + 1}: idle", total=None)
                    for worker_id in range(args.workers)
                ]

                def on_status(worker_id: int, prompt_name: str, status: str) -> None:
                    progress.update(
                        worker_tasks[worker_id],
                        description=f"Worker {worker_id + 1}: {prompt_name} - {status}",
                    )

                results = collect_targets(
                    targets,
                    client,
                    store,
                    args.workers,
                    on_status,
                    lambda: progress.advance(overall_task),
                )
    except RuntimeError as error:
        console.print(f"[red]{error}[/red]")
        return 2

    saved = sum(result.saved for result in results)
    failed = [result for result in results if result.error]
    console.print(f"Saved {saved}/{total} requested image(s) across {len(targets)} prompt(s).")
    if failed:
        table = Table(title="Prompts needing follow-up")
        table.add_column("Prompt")
        table.add_column("Result")
        for result in failed:
            table.add_row(result.prompt_id, result.error or "Unknown error")
        console.print(table)
        return 1
    return 0


def _print_plan(console: Console, targets, target_count: int) -> None:
    total = sum(target.needed for target in targets)
    console.print(f"Dry run: {total} image(s) needed for {len(targets)} prompt(s), target {target_count} each.")
    table = Table()
    table.add_column("Prompt")
    table.add_column("Missing", justify="right")
    for target in targets:
        table.add_row(f"{target.name} ({target.prompt_id})", str(target.needed))
    console.print(table)