from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError


MAX_IMAGE_BYTES = 15 * 1024 * 1024
MAX_IMAGE_DIMENSION = 1200
SUPPORTED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp", "image/avif"}
SUPPORTED_FORMATS = {"JPEG", "PNG", "WEBP", "AVIF"}


def convert_to_webp(data: bytes, content_type: str) -> bytes:
    if not data:
        raise ValueError("The image is empty")
    if len(data) > MAX_IMAGE_BYTES:
        raise ValueError("The image exceeds the 15 MiB limit")
    if content_type.lower().split(";", 1)[0].strip() not in SUPPORTED_MIME_TYPES:
        raise ValueError("Unsupported image format")

    try:
        with Image.open(BytesIO(data)) as source:
            if source.format not in SUPPORTED_FORMATS:
                raise ValueError("Unsupported image format")
            source.verify()
        with Image.open(BytesIO(data)) as source:
            image = ImageOps.exif_transpose(source)
            image.thumbnail((MAX_IMAGE_DIMENSION, MAX_IMAGE_DIMENSION), Image.Resampling.LANCZOS)
            has_alpha = "A" in image.getbands() or "transparency" in image.info
            image = image.convert("RGBA" if has_alpha else "RGB")
            output = BytesIO()
            image.save(output, format="WEBP", quality=82, method=6)
            return output.getvalue()
    except (UnidentifiedImageError, OSError) as error:
        raise ValueError("Invalid or damaged image") from error