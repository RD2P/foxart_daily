import json
import math
import time
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from threading import Lock
from typing import Callable
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from .image_processing import MAX_IMAGE_BYTES, SUPPORTED_MIME_TYPES, convert_to_webp


API_URL = "https://commons.wikimedia.org/w/api.php"
USER_AGENT = "Foxart-Daily-Reference-CLI/1.0 (local drawing-practice tool)"
MAX_SEARCH_OFFSET = 5000
SEARCH_BATCH_SIZE = 20
MAX_RETRIES = 4
DEFAULT_MAX_RETRY_WAIT = 60.0

StatusCallback = Callable[[str], None]


class WikimediaError(RuntimeError):
    pass


class WikimediaDeferredError(WikimediaError):
    pass


@dataclass(frozen=True)
class Candidate:
    title: str
    url: str
    mime: str
    size_bytes: int


@dataclass(frozen=True)
class SearchPage:
    candidates: list[Candidate]
    next_offset: int | None


def parse_retry_after(value: str | None) -> float:
    if not value:
        return 0
    try:
        return max(0.0, float(value))
    except ValueError:
        try:
            return max(0.0, (parsedate_to_datetime(value).timestamp() - time.time()))
        except (TypeError, ValueError, OverflowError):
            return 0


def validate_wikimedia_url(url: str) -> None:
    parsed = urlsplit(url)
    if parsed.scheme != "https" or parsed.username or parsed.password:
        raise WikimediaError("Only credential-free HTTPS Wikimedia URLs are allowed")
    if parsed.port not in (None, 443):
        raise WikimediaError("Only standard HTTPS ports are allowed")
    if parsed.hostname not in {"commons.wikimedia.org", "upload.wikimedia.org"}:
        raise WikimediaError("Unexpected Wikimedia host")


class WikimediaRedirectHandler(HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        validate_wikimedia_url(new_url)
        return super().redirect_request(request, response, code, message, headers, new_url)


class RequestPacer:
    def __init__(self, interval_seconds: float, sleep: Callable[[float], None] = time.sleep):
        self.interval_seconds = interval_seconds
        self.sleep = sleep
        self._lock = Lock()
        self._next_request_at = 0.0

    def wait(self, on_status: StatusCallback | None = None) -> None:
        with self._lock:
            now = time.monotonic()
            delay = max(0.0, self._next_request_at - now)
            self._next_request_at = max(now, self._next_request_at) + self.interval_seconds
        if delay:
            wait_with_countdown(delay, "Pacing requests", on_status, self.sleep)


def wait_with_countdown(
    seconds: float,
    message: str,
    on_status: StatusCallback | None,
    sleep: Callable[[float], None] = time.sleep,
) -> None:
    remaining = max(0.0, seconds)
    while remaining > 0:
        if on_status:
            on_status(f"{message}: {math.ceil(remaining)}s")
        interval = min(1.0, remaining)
        sleep(interval)
        remaining = max(0.0, remaining - interval)


class WikimediaClient:
    def __init__(
        self,
        request_interval: float = 1.0,
        max_retry_wait: float = DEFAULT_MAX_RETRY_WAIT,
        opener=None,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self._opener = opener or build_opener(WikimediaRedirectHandler())
        self._sleep = sleep
        self._pacer = RequestPacer(request_interval, sleep)
        self._max_retry_wait = max_retry_wait

    def _wait_before_retry(
        self,
        delay: float,
        message: str,
        on_status: StatusCallback | None,
    ) -> None:
        if delay > self._max_retry_wait:
            raise WikimediaDeferredError(
                f"Wikimedia requested a {math.ceil(delay)}s retry wait, above the "
                f"{self._max_retry_wait:g}s limit; prompt deferred"
            )
        wait_with_countdown(delay, message, on_status, self._sleep)

    def search(
        self,
        query: str,
        offset: int,
        on_status: StatusCallback | None = None,
    ) -> SearchPage:
        if not isinstance(offset, int) or offset < 0 or offset > MAX_SEARCH_OFFSET:
            raise ValueError("Invalid search offset")
        parameters = {
            "action": "query",
            "generator": "search",
            "gsrsearch": query,
            "gsrnamespace": "6",
            "gsrlimit": str(SEARCH_BATCH_SIZE),
            "prop": "imageinfo",
            "iiprop": "url|mime|size",
            "format": "json",
            "formatversion": "2",
        }
        if offset:
            parameters["gsroffset"] = str(offset)
        url = f"{API_URL}?{urlencode(parameters)}"

        for attempt in range(MAX_RETRIES + 1):
            data, headers = self._request_bytes(url, 4 * 1024 * 1024, on_status)
            try:
                payload = json.loads(data)
            except (UnicodeDecodeError, json.JSONDecodeError) as error:
                raise WikimediaError("Wikimedia returned invalid JSON") from error
            api_error = payload.get("error") or {}
            if api_error.get("code") == "cirrussearch-too-busy-error":
                if attempt == MAX_RETRIES:
                    raise WikimediaError(api_error.get("info") or "Wikimedia search remained busy")
                delay = max(1.0 * (2**attempt), parse_retry_after(headers.get("Retry-After")))
                self._wait_before_retry(delay, "Wikimedia search busy; retrying", on_status)
                continue
            if api_error:
                raise WikimediaError(api_error.get("info") or "Wikimedia search failed")
            return self._parse_search_page(payload)
        raise WikimediaError("Wikimedia search remained busy")

    def download(self, candidate: Candidate, on_status: StatusCallback | None = None) -> bytes:
        validate_wikimedia_url(candidate.url)
        data, headers = self._request_bytes(candidate.url, MAX_IMAGE_BYTES, on_status)
        content_type = headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        if content_type not in SUPPORTED_MIME_TYPES:
            raise WikimediaError("Unsupported image format")
        try:
            return convert_to_webp(data, content_type)
        except ValueError as error:
            raise WikimediaError(str(error)) from error

    def _request_bytes(
        self,
        url: str,
        max_bytes: int,
        on_status: StatusCallback | None,
    ) -> tuple[bytes, dict[str, str]]:
        validate_wikimedia_url(url)
        for attempt in range(MAX_RETRIES + 1):
            self._pacer.wait(on_status)
            request = Request(url, headers={"User-Agent": USER_AGENT})
            try:
                with self._opener.open(request, timeout=30) as response:
                    data = response.read(max_bytes + 1)
                    if len(data) > max_bytes:
                        raise WikimediaError("The response exceeds the allowed size")
                    headers = {key: value for key, value in response.headers.items()}
                    return data, headers
            except HTTPError as error:
                if error.code not in (429, 503) or attempt == MAX_RETRIES:
                    raise WikimediaError(f"Wikimedia returned HTTP {error.code}") from error
                retry_after = error.headers.get("Retry-After")
                error.close()
                delay = max(1.0 * (2**attempt), parse_retry_after(retry_after))
                self._wait_before_retry(delay, "Wikimedia busy; retrying", on_status)
            except (URLError, TimeoutError, OSError) as error:
                if attempt == MAX_RETRIES:
                    raise WikimediaError(f"Wikimedia request failed: {error}") from error
                wait_with_countdown(1.0 * (2**attempt), "Network error; retrying", on_status, self._sleep)
        raise WikimediaError("Wikimedia request failed")

    @staticmethod
    def _parse_search_page(payload: dict) -> SearchPage:
        query = payload.get("query") or {}
        pages = query.get("pages") or []
        if isinstance(pages, dict):
            pages = list(pages.values())
        candidates = []
        for page in pages:
            image = (page.get("imageinfo") or [{}])[0]
            mime = str(image.get("mime") or "").lower()
            title = page.get("title")
            url = image.get("url")
            size = image.get("size")
            if (
                not title
                or not url
                or mime not in SUPPORTED_MIME_TYPES
                or not isinstance(size, int)
                or size < 1
                or size > MAX_IMAGE_BYTES
            ):
                continue
            try:
                validate_wikimedia_url(url)
            except WikimediaError:
                continue
            candidates.append(Candidate(title=title, url=url, mime=mime, size_bytes=size))

        continuation = payload.get("continue") or {}
        next_offset = continuation.get("gsroffset")
        if not isinstance(next_offset, int) or next_offset < 0 or next_offset > MAX_SEARCH_OFFSET:
            next_offset = None
        return SearchPage(candidates=candidates, next_offset=next_offset)