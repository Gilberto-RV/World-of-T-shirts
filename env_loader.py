import os
from pathlib import Path


def load_project_env(path=".env"):
    try:
        from dotenv import load_dotenv
    except ModuleNotFoundError:
        _load_env_without_dependency(path)
        return False

    load_dotenv(path)
    return True


def _load_env_without_dependency(path):
    env_path = Path(path)
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)
