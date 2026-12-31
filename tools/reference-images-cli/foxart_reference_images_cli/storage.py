import json
import os
import re
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


METADATA_PATH = Path("src/features/prompts/data/reference-images.json")
IMAGE_DIRECTORY = Path("public/images")


class CollectionLock:
    def __init__(self, project_root: Path):
        self.path = project_root / ".reference-images-cli.lock"
        self._file = None

    def __enter__(self):
        self._file = self.path.open("a+")
        try:
            if os.name == "nt":
                import msvcrt

                self._file.seek(0)
                if not self._file.read(1):
                    self._file.write("\0")
                    self._file.flush()
                self._file.seek(0)
                msvcrt.locking(self._file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(self._file.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            self._file.close()
            self._file = None
            raise RuntimeError("Another reference-image CLI process is already running") from error
        return self

    def __exit__(self, *_):
        if self._file is None:
            return
        try:
            if os.name == "nt":
                import msvcrt

                self._file.seek(0)
                msvcrt.locking(self._file.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(self._file.fileno(), fcntl.LOCK_UN)
        finally:
            self._file.close()
            self._file = None


class ImageStore:
    def __init__(self, project_root: Path):
        self.project_root = project_root
        self.metadata_path = project_root / METADATA_PATH
        self.image_directory = project_root / IMAGE_DIRECTORY
        self._write_lock = threading.Lock()

    def read_metadata(self) -> dict[str, Any]:
        try:
            metadata = json.loads(self.metadata_path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {}
        except json.JSONDecodeError as error:
            raise ValueError(f"Image metadata is invalid JSON: {error}") from error

        if not isinstance(metadata, dict):
            raise ValueError("Image metadata must be a JSON object")
        for prompt_id, record in metadata.items():
            if not isinstance(record, dict) or not isinstance(record.get("images"), list):
                raise ValueError(f"Image metadata for {prompt_id} is invalid")
            for image in record["images"]:
                if not isinstance(image, dict) or any(
                    not isinstance(image.get(field), str)
                    for field in ("path", "sourceUrl", "downloadedAt", "attribution")
                ):
                    raise ValueError(f"An image record for {prompt_id} is invalid")
        return metadata

    def save_image(
        self,
        prompt_id: str,
        source_url: str,
        attribution: str,
        webp_data: bytes,
    ) -> dict[str, str] | None:
        with self._write_lock:
            metadata = self.read_metadata()
            record = metadata.get(prompt_id, {"images": []})
            existing_images = record["images"]
            if any(image["sourceUrl"] == source_url for image in existing_images):
                return None

            index = self._next_image_index(prompt_id, existing_images)
            filename = f"{prompt_id}-{index:02d}.webp"
            self.image_directory.mkdir(parents=True, exist_ok=True)
            destination = self.image_directory / filename
            if destination.exists():
                raise FileExistsError(f"Image slot already exists: {destination}")

            image_temporary = self._write_temporary(self.image_directory, filename, webp_data)
            try:
                os.replace(image_temporary, destination)
            except OSError:
                image_temporary.unlink(missing_ok=True)
                raise
            image_record = {
                "path": f"/images/{filename}",
                "sourceUrl": source_url,
                "downloadedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                "attribution": attribution,
            }
            metadata[prompt_id] = {**record, "images": [*existing_images, image_record]}
            try:
                self._write_metadata(metadata)
            except OSError:
                destination.unlink(missing_ok=True)
                raise
            return image_record

    def _next_image_index(self, prompt_id: str, images: list[dict[str, str]]) -> int:
        pattern = re.compile(rf"^{re.escape(prompt_id)}-(\d+)\.webp$", re.IGNORECASE)
        used: set[int] = set()
        for image in images:
            match = pattern.fullmatch(Path(image["path"]).name)
            if match:
                used.add(int(match.group(1)))
        if self.image_directory.exists():
            for path in self.image_directory.iterdir():
                match = pattern.fullmatch(path.name)
                if match:
                    used.add(int(match.group(1)))
        for index in range(1, 10_000):
            if index not in used:
                return index
        raise ValueError(f"No image slots remain for {prompt_id}")

    def _write_metadata(self, metadata: dict[str, Any]) -> None:
        self.metadata_path.parent.mkdir(parents=True, exist_ok=True)
        data = f"{json.dumps(metadata, indent=2, ensure_ascii=False)}\n".encode("utf-8")
        temporary = self._write_temporary(self.metadata_path.parent, self.metadata_path.name, data)
        try:
            os.replace(temporary, self.metadata_path)
        except OSError:
            temporary.unlink(missing_ok=True)
            raise

    @staticmethod
    def _write_temporary(directory: Path, filename: str, data: bytes) -> Path:
        descriptor, temporary_name = tempfile.mkstemp(
            prefix=f".{filename}.", suffix=".tmp", dir=directory
        )
        temporary = Path(temporary_name)
        try:
            with os.fdopen(descriptor, "wb") as output:
                output.write(data)
                output.flush()
                os.fsync(output.fileno())
        except OSError:
            temporary.unlink(missing_ok=True)
            raise
        return temporary