import json
import tempfile
import threading
import unittest
from email.message import Message
from io import BytesIO
from pathlib import Path
from urllib.parse import parse_qs, urlsplit
from urllib.error import HTTPError

from PIL import Image

from foxart_reference_images_cli.catalog import load_catalog
from foxart_reference_images_cli.collection import PromptTarget, build_targets, collect_targets
from foxart_reference_images_cli.image_processing import convert_to_webp
from foxart_reference_images_cli.storage import CollectionLock, ImageStore
from foxart_reference_images_cli.wikimedia import (
    Candidate,
    SearchPage,
    WikimediaClient,
    WikimediaDeferredError,
    parse_retry_after,
    wait_with_countdown,
)


def make_webp() -> bytes:
    from io import BytesIO

    output = BytesIO()
    Image.new("RGB", (2, 1), "red").save(output, format="WEBP")
    return output.getvalue()


class ReferenceImageCliTests(unittest.TestCase):
    def test_load_catalog_reads_the_shared_prompt_manifest(self):
        catalog = load_catalog(Path(__file__).resolve().parents[3])
        self.assertEqual(len(catalog), 83)
        self.assertEqual(catalog[0]["id"], "pear")
        self.assertEqual(catalog[-1]["id"], "line-only")

    def test_cli_process_lock_rejects_a_second_writer(self):
        with tempfile.TemporaryDirectory() as directory:
            with CollectionLock(Path(directory)):
                with self.assertRaisesRegex(RuntimeError, "already running"):
                    with CollectionLock(Path(directory)):
                        pass

    def test_image_conversion_resizes_and_writes_webp(self):
        from io import BytesIO

        image_data = BytesIO()
        Image.new("RGB", (2400, 1200), "blue").save(image_data, format="PNG")
        converted = convert_to_webp(image_data.getvalue(), "image/png")
        with Image.open(BytesIO(converted)) as image:
            self.assertEqual(image.format, "WEBP")
            self.assertEqual(image.size, (1200, 600))

    def test_store_uses_next_free_file_slot_and_merges_metadata(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            store = ImageStore(root)
            store.image_directory.mkdir(parents=True)
            (store.image_directory / "pear-01.webp").write_bytes(b"existing")
            (store.image_directory / "pear-02.webp").write_bytes(b"orphan")
            store.metadata_path.parent.mkdir(parents=True)
            store.metadata_path.write_text(json.dumps({
                "pear": {"images": [{
                    "path": "/images/pear-01.webp",
                    "sourceUrl": "https://upload.wikimedia.org/old.webp",
                    "downloadedAt": "2026-01-01T00:00:00Z",
                    "attribution": "Old image",
                }]},
                "shell": {"images": []},
            }), encoding="utf-8")

            image = store.save_image(
                "pear", "https://upload.wikimedia.org/new.webp", "New image", make_webp()
            )

            self.assertEqual(image["path"], "/images/pear-03.webp")
            self.assertEqual(len(store.read_metadata()["pear"]["images"]), 2)
            self.assertEqual(store.read_metadata()["shell"]["images"], [])
            self.assertEqual((store.image_directory / "pear-01.webp").read_bytes(), b"existing")
            self.assertIsNone(store.save_image(
                "pear", "https://upload.wikimedia.org/new.webp", "New image", make_webp()
            ))

    def test_build_targets_tops_up_prompts_that_have_one_image(self):
        catalog = [
            {"id": "pear", "name": "Pear", "category": "Fruit", "tags": []},
            {"id": "shell", "name": "Sea shell", "category": "Nature", "tags": []},
        ]
        metadata = {"pear": {"images": [{"sourceUrl": "one"}]}}
        targets = build_targets(catalog, metadata, 2)
        self.assertEqual([(target.prompt_id, target.needed) for target in targets], [("pear", 1), ("shell", 2)])

    def test_search_parses_candidates_and_continuation(self):
        payload = {
            "continue": {"gsroffset": 20, "continue": "gsroffset|20"},
            "query": {"pages": [
                {"title": "File:Pear.jpg", "imageinfo": [{
                    "url": "https://upload.wikimedia.org/pear.jpg", "mime": "image/jpeg", "size": 100,
                }]},
                {"title": "File:Unsupported.svg", "imageinfo": [{
                    "url": "https://upload.wikimedia.org/shape.svg", "mime": "image/svg+xml", "size": 100,
                }]},
            ]},
        }

        class FakeClient(WikimediaClient):
            def _request_bytes(self, url, max_bytes, on_status):
                self.request_url = url
                return json.dumps(payload).encode(), {}

        client = FakeClient(request_interval=0)
        page = client.search("Pear", 0)
        query = parse_qs(urlsplit(client.request_url).query)
        self.assertEqual(query["gsrnamespace"], ["6"])
        self.assertEqual(query["gsrlimit"], ["20"])
        self.assertEqual(len(page.candidates), 1)
        self.assertEqual(page.next_offset, 20)

    def test_http_busy_response_retries_and_honors_retry_after(self):
        headers = Message()
        headers["Retry-After"] = "0"

        class Response:
            headers = {"Content-Type": "application/json"}

            def __enter__(self):
                return self

            def __exit__(self, *_):
                return None

            def read(self, _limit):
                return b"{}"

        class FakeOpener:
            calls = 0

            def open(self, request, timeout):
                self.calls += 1
                if self.calls == 1:
                    raise HTTPError(request.full_url, 503, "Busy", headers, BytesIO())
                return Response()

        waits = []
        opener = FakeOpener()
        client = WikimediaClient(request_interval=0, opener=opener, sleep=waits.append)
        data, _ = client._request_bytes("https://commons.wikimedia.org/w/api.php", 1024, None)
        self.assertEqual(data, b"{}")
        self.assertEqual(opener.calls, 2)
        self.assertEqual(waits, [1.0])

    def test_http_retry_after_over_limit_defers_without_sleeping(self):
        headers = Message()
        headers["Retry-After"] = "501"

        class FakeOpener:
            calls = 0

            def open(self, request, timeout):
                self.calls += 1
                raise HTTPError(request.full_url, 503, "Busy", headers, BytesIO())

        waits = []
        opener = FakeOpener()
        client = WikimediaClient(request_interval=0, opener=opener, sleep=waits.append)
        with self.assertRaisesRegex(WikimediaDeferredError, "501s retry wait"):
            client._request_bytes("https://commons.wikimedia.org/w/api.php", 1024, None)
        self.assertEqual(opener.calls, 1)
        self.assertEqual(waits, [])

    def test_retry_countdown_updates_status_and_parses_retry_after(self):
        waits = []
        statuses = []
        wait_with_countdown(2.0, "Retrying", statuses.append, waits.append)
        self.assertEqual(statuses, ["Retrying: 2s", "Retrying: 1s"])
        self.assertEqual(waits, [1.0, 1.0])
        self.assertEqual(parse_retry_after("12"), 12.0)

    def test_busy_search_payload_retries_before_returning_results(self):
        busy = {"error": {"code": "cirrussearch-too-busy-error", "info": "Busy"}}
        successful = {"query": {"pages": []}}

        class FakeClient(WikimediaClient):
            responses = [busy, successful]

            def _request_bytes(self, url, max_bytes, on_status):
                return json.dumps(self.responses.pop(0)).encode(), {"Retry-After": "0"}

        waits = []
        page = FakeClient(request_interval=0, sleep=waits.append).search("Pear", 0)
        self.assertEqual(page.candidates, [])
        self.assertEqual(waits, [1.0])

    def test_busy_search_retry_after_over_limit_defers_without_sleeping(self):
        busy = {"error": {"code": "cirrussearch-too-busy-error", "info": "Busy"}}

        class FakeClient(WikimediaClient):
            def _request_bytes(self, url, max_bytes, on_status):
                return json.dumps(busy).encode(), {"Retry-After": "600"}

        waits = []
        client = FakeClient(request_interval=0, sleep=waits.append)
        with self.assertRaisesRegex(WikimediaDeferredError, "600s retry wait"):
            client.search("Pear", 0)
        self.assertEqual(waits, [])

    def test_download_retry_over_limit_defers_only_that_prompt(self):
        targets = [
            PromptTarget("pear", "Pear", 1, frozenset()),
            PromptTarget("shell", "Sea shell", 1, frozenset()),
        ]
        statuses = []

        class FakeClient:
            def search(self, query, offset, on_status):
                return SearchPage([Candidate(
                    title=f"File:{query}.jpg",
                    url=f"https://upload.wikimedia.org/{query}.jpg",
                    mime="image/jpeg",
                    size_bytes=100,
                )], None)

            def download(self, candidate, on_status):
                if candidate.url.lower().endswith("pear.jpg"):
                    raise WikimediaDeferredError("Wikimedia requested a 600s retry wait; prompt deferred")
                return make_webp()

        with tempfile.TemporaryDirectory() as directory:
            store = ImageStore(Path(directory))
            results = collect_targets(
                targets,
                FakeClient(),
                store,
                1,
                lambda worker, prompt, message: statuses.append((prompt, message)),
                lambda: None,
            )

        self.assertEqual([(result.prompt_id, result.saved) for result in results], [("pear", 0), ("shell", 1)])
        self.assertTrue(any("Deferred:" in message for _, message in statuses))

    def test_search_retry_over_limit_defers_and_continues_to_next_prompt(self):
        targets = [
            PromptTarget("pear", "Pear", 1, frozenset()),
            PromptTarget("shell", "Sea shell", 1, frozenset()),
        ]
        statuses = []

        class FakeClient:
            def search(self, query, offset, on_status):
                if query == "Pear":
                    raise WikimediaDeferredError("Wikimedia requested a 600s retry wait; prompt deferred")
                return SearchPage([Candidate(
                    title=f"File:{query}.jpg",
                    url=f"https://upload.wikimedia.org/{query}.jpg",
                    mime="image/jpeg",
                    size_bytes=100,
                )], None)

            def download(self, candidate, on_status):
                return make_webp()

        with tempfile.TemporaryDirectory() as directory:
            results = collect_targets(
                targets,
                FakeClient(),
                ImageStore(Path(directory)),
                1,
                lambda worker, prompt, message: statuses.append((prompt, message)),
                lambda: None,
            )

        self.assertEqual([(result.prompt_id, result.saved) for result in results], [("pear", 0), ("shell", 1)])
        self.assertIn(("Pear", "Deferred: retry later"), statuses)

    def test_collection_uses_bounded_workers_and_saves_multiple_prompts(self):
        with tempfile.TemporaryDirectory() as directory:
            store = ImageStore(Path(directory))
            targets = [PromptTarget(f"prompt-{index}", f"Prompt {index}", 1, frozenset()) for index in range(3)]
            barrier = threading.Barrier(2)
            active = 0
            peak = 0
            download_calls = 0
            lock = threading.Lock()
            data = make_webp()

            class FakeClient:
                def search(self, query, offset, on_status):
                    return SearchPage([Candidate(
                        title=f"File:{query}.jpg",
                        url=f"https://upload.wikimedia.org/{query}.jpg",
                        mime="image/jpeg",
                        size_bytes=100,
                    )], None)

                def download(self, candidate, on_status):
                    nonlocal active, peak, download_calls
                    with lock:
                        active += 1
                        peak = max(peak, active)
                        download_calls += 1
                        call_number = download_calls
                    if call_number <= 2:
                        barrier.wait(timeout=2)
                    with lock:
                        active -= 1
                    return data

            saved = 0

            def on_saved():
                nonlocal saved
                saved += 1

            results = collect_targets(targets, FakeClient(), store, 2, lambda *_: None, on_saved)
            self.assertEqual(saved, 3)
            self.assertEqual(len(results), 3)
            self.assertEqual(peak, 2)


if __name__ == "__main__":
    unittest.main()