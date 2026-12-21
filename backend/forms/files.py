"""Upload checks. The browser's Content-Type is never trusted: the extension must be allowed AND
the first bytes must match that kind of file (so a renamed .exe or .html is refused)."""

import zipfile
from pathlib import PurePosixPath

from rest_framework import serializers

IMAGE_EXT = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}

FILE_KINDS = {
    "document": {".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt"},
    "spreadsheet": {".xls", ".xlsx", ".ods", ".csv"},
    "presentation": {".ppt", ".pptx", ".odp"},
    "pdf": {".pdf"},
    "image": set(IMAGE_EXT),
}

CONTENT_TYPES = {
    **IMAGE_EXT,
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".odt": "application/vnd.oasis.opendocument.text",
    ".rtf": "application/rtf",
    ".txt": "text/plain; charset=utf-8",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ods": "application/vnd.oasis.opendocument.spreadsheet",
    ".csv": "text/csv; charset=utf-8",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".odp": "application/vnd.oasis.opendocument.presentation",
}

OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"
THEME_IMAGE_MAX = 2 * 1024 * 1024


def extension(name):
    return PurePosixPath((name or "").replace("\\", "/")).suffix.lower()


def display_name(name):
    return (name or "file").replace("\\", "/").rsplit("/", 1)[-1][:200] or "file"


def _head(f, n=64 * 1024):
    f.seek(0)
    data = f.read(n)
    f.seek(0)
    return data


def _zip_has(f, member_check):
    try:
        f.seek(0)
        with zipfile.ZipFile(f) as z:
            names = z.namelist()
        return member_check(names)
    except (zipfile.BadZipFile, OSError, ValueError):
        return False
    finally:
        f.seek(0)


def content_matches(f, ext):
    head = _head(f)
    if ext == ".pdf":
        return head.startswith(b"%PDF-")
    if ext == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in (".jpg", ".jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    if ext == ".gif":
        return head[:6] in (b"GIF87a", b"GIF89a")
    if ext == ".webp":
        return head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if ext in (".doc", ".xls", ".ppt"):
        return head.startswith(OLE)
    if ext == ".rtf":
        return head.startswith(b"{\\rtf")
    if ext in (".docx", ".xlsx", ".pptx"):
        return head.startswith(b"PK\x03\x04") and _zip_has(f, lambda names: "[Content_Types].xml" in names)
    if ext in (".odt", ".ods", ".odp"):
        return head.startswith(b"PK\x03\x04") and _zip_has(f, lambda names: "mimetype" in names)
    if ext in (".txt", ".csv"):
        if b"\x00" in head:
            return False
        try:
            head.decode("utf-8")
        except UnicodeDecodeError as e:
            # A multi-byte character cut at the end of the sample is fine.
            return e.start >= len(head) - 3
        return True
    return False


def check_answer_file(f, *, kinds, max_mb):
    """Raise ValidationError unless the upload is an allowed, genuine file within the size limit."""
    allowed = set().union(*(FILE_KINDS[k] for k in (kinds or FILE_KINDS)))
    ext = extension(f.name)
    if ext not in allowed:
        raise serializers.ValidationError(f"{display_name(f.name)}: this type of file is not accepted.")
    if f.size == 0:
        raise serializers.ValidationError(f"{display_name(f.name)}: the file is empty.")
    if f.size > max_mb * 1024 * 1024:
        raise serializers.ValidationError(f"{display_name(f.name)}: the file is larger than {max_mb} MB.")
    if not content_matches(f, ext):
        raise serializers.ValidationError(f"{display_name(f.name)}: the file's contents do not match its type.")


def check_theme_image(f):
    ext = extension(f.name)
    if ext not in IMAGE_EXT:
        raise serializers.ValidationError("Upload a PNG, JPG, GIF or WebP image.")
    if f.size > THEME_IMAGE_MAX:
        raise serializers.ValidationError("The image is larger than 2 MB.")
    if not content_matches(f, ext):
        raise serializers.ValidationError("The file's contents do not match its type.")
