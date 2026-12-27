"""Install the Actions secret in Django's dotenv file without logging the value."""
import os
import re
import sys
import tempfile
from pathlib import Path

target = Path(sys.argv[1]) / "backend" / ".env"
key = sys.stdin.read().strip()
if not re.fullmatch(r"gsk_[A-Za-z0-9_-]+", key):
    sys.exit("Invalid GROQ_API_KEY format")
if target.is_symlink():
    sys.exit("Refusing to replace a linked dotenv file")
old = target.read_text() if target.exists() else ""
entry = "GROQ_API_KEY=" + key
pattern = r"(?m)^[ \t]*(?:export[ \t]+)?GROQ_API_KEY[ \t]*=.*$"
new = re.sub(pattern, entry, old) if re.search(pattern, old) else old.rstrip("\n") + "\n" + entry + "\n"
if old != new:
    with tempfile.NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as tmp:
        tmp.write(new)
        if target.exists():
            info = target.stat()
            os.fchown(tmp.fileno(), info.st_uid, info.st_gid)
            os.fchmod(tmp.fileno(), info.st_mode & 0o640)
    os.replace(tmp.name, target)
print("Backend Groq configuration present")
