#!/usr/bin/env python3
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tarfile
import tempfile
from urllib.parse import urlparse
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CHROME_ROOT = ROOT / "extension" / "chrome"
SRC_ROOT = ROOT / "src"
PUBLIC_ROOT = SRC_ROOT / "public"
MIGRATIONS_ROOT = ROOT / "src" / "migrations"
CHROME_VERSION_RE = re.compile(r"^\d+(?:\.\d+){0,3}$")
CHROME_RUNTIME_FILES = [
    "app.css", "app.html", "app.js",
    "popup.css", "popup.html", "popup.js",
    "review.css", "review.html", "review.js",
    "service-worker.js", "smart-capture.js",
    "design-system.css", "theme-init.js", "icons.svg", "brand-mark.svg",
]


def command(*args: str, cwd: Path = ROOT, env: dict[str, str] | None = None) -> str:
    result = subprocess.run(args, cwd=cwd, env=env, check=True, text=True, stdout=subprocess.PIPE)
    return result.stdout.strip()


def git_metadata(allow_dirty: bool) -> tuple[str, int, bool]:
    commit = command("git", "rev-parse", "HEAD")
    dirty = bool(command("git", "status", "--porcelain"))
    if dirty and not allow_dirty:
        raise SystemExit("working tree is dirty; commit/review changes first or pass --allow-dirty for a test build")
    epoch = int(command("git", "show", "-s", "--format=%ct", "HEAD"))
    return commit, epoch, dirty


def validate_api_url(value: str) -> tuple[str, str]:
    parsed = urlparse(value.strip())
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password or parsed.fragment or parsed.query:
        raise SystemExit("--api-url must be an HTTPS URL without credentials, query, or fragment")
    normalized = value.strip().rstrip("/")
    origin = f"{parsed.scheme}://{parsed.netloc}"
    return normalized, origin


def validate_version(value: str) -> str:
    value = value.strip()
    if not CHROME_VERSION_RE.fullmatch(value):
        raise SystemExit("release version must use Chrome-compatible 1-4 numeric dot-separated components, e.g. 0.2.0")
    return value


def copy_file(source: Path, destination: Path, executable: bool = False) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, destination)
    destination.chmod(0o755 if executable else 0o644)


def build_go_binary(package: str, destination: Path, goos: str, goarch: str) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    env = os.environ.copy()
    env.update({"CGO_ENABLED": "0", "GOOS": goos, "GOARCH": goarch})
    subprocess.run(
        ["go", "build", "-trimpath", "-buildvcs=false", "-ldflags=-s -w -buildid=", "-o", str(destination), package],
        cwd=SRC_ROOT,
        env=env,
        check=True,
    )
    destination.chmod(0o755)


def write_json(path: Path, value: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def stage_server(stage: Path, version: str, commit: str, epoch: int, dirty: bool, goos: str, goarch: str) -> Path:
    root = stage / f"vade-server-{version}-{goos}-{goarch}"
    suffix = ".exe" if goos == "windows" else ""
    build_go_binary("./public/cmd/api", root / "bin" / f"vade-api{suffix}", goos, goarch)
    build_go_binary("./public/cmd/migrate", root / "bin" / f"vade-migrate{suffix}", goos, goarch)
    copy_file(PUBLIC_ROOT / "config" / "production.example.yaml", root / "config" / "production.example.yaml")
    for scope in ("auth", "vocab"):
        for migration in sorted((MIGRATIONS_ROOT / scope).glob("*.sql")):
            copy_file(migration, root / "migrations" / scope / migration.name)
    write_json(root / "BUILD.json", {
        "version": version, "git_commit": commit, "git_dirty": dirty,
        "source_date_epoch": epoch, "goos": goos, "goarch": goarch,
    })
    return root


def stage_chrome(stage: Path, version: str, api_url: str, api_origin: str) -> Path:
    root = stage / "chrome"
    root.mkdir(parents=True, exist_ok=True)
    for relative in CHROME_RUNTIME_FILES:
        copy_file(CHROME_ROOT / relative, root / relative)
    for source in sorted((CHROME_ROOT / "lib").glob("*.js")):
        copy_file(source, root / "lib" / source.name)
    for source in sorted((CHROME_ROOT / "locales").glob("*.js")):
        copy_file(source, root / "locales" / source.name)
    metadata_locales = CHROME_ROOT / "_locales"
    for source in sorted(path for path in metadata_locales.rglob("*") if path.is_file()):
        copy_file(source, root / "_locales" / source.relative_to(metadata_locales))
    for source in sorted((CHROME_ROOT / "icons").glob("*.png")):
        copy_file(source, root / "icons" / source.name)
    # Fonts and their license are runtime assets, just like the local SVG icons.
    for source in sorted((CHROME_ROOT / "fonts").iterdir()):
        if source.suffix == ".woff2" or source.name in {"fonts.css", "OFL.txt", "manifest.json"}:
            copy_file(source, root / "fonts" / source.name)

    manifest = json.loads((CHROME_ROOT / "manifest.json").read_text(encoding="utf-8"))
    manifest["version"] = version
    manifest["host_permissions"] = [f"{api_origin}/*"]
    write_json(root / "manifest.json", manifest)

    constants = (root / "lib" / "constants.js").read_text(encoding="utf-8")
    old = 'apiBaseUrl: "http://localhost:18081"'
    if old not in constants:
        raise SystemExit("could not locate default API URL in Chrome constants.js")
    constants = constants.replace(old, f"apiBaseUrl: {json.dumps(api_url)}", 1)
    (root / "lib" / "constants.js").write_text(constants, encoding="utf-8")
    return root


def tar_gz_directory(source: Path, destination: Path, epoch: int) -> None:
    with destination.open("wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=epoch) as gz:
            with tarfile.open(fileobj=gz, mode="w", format=tarfile.PAX_FORMAT) as archive:
                for path in [source, *sorted(source.rglob("*"))]:
                    arcname = path.relative_to(source.parent).as_posix()
                    info = archive.gettarinfo(str(path), arcname=arcname)
                    info.mtime = epoch
                    info.uid = info.gid = 0
                    info.uname = info.gname = ""
                    if path.is_file():
                        with path.open("rb") as handle:
                            archive.addfile(info, handle)
                    else:
                        archive.addfile(info)


def zip_directory(source: Path, destination: Path) -> None:
    fixed_time = (1980, 1, 1, 0, 0, 0)
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for path in sorted(p for p in source.rglob("*") if p.is_file()):
            relative = path.relative_to(source).as_posix()
            info = zipfile.ZipInfo(relative, fixed_time)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o644 & 0xFFFF) << 16
            archive.writestr(info, path.read_bytes())


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def main() -> None:
    manifest_version = json.loads((CHROME_ROOT / "manifest.json").read_text(encoding="utf-8"))["version"]
    parser = argparse.ArgumentParser(description="Build reproducible vade server + Chrome release artifacts")
    parser.add_argument("--version", default=manifest_version)
    parser.add_argument("--api-url", required=True, help="production HTTPS API base URL embedded in Chrome package")
    parser.add_argument("--goos", default=command("go", "env", "GOOS"))
    parser.add_argument("--goarch", default=command("go", "env", "GOARCH"))
    parser.add_argument("--output", default=str(ROOT / "dist"))
    parser.add_argument("--allow-dirty", action="store_true")
    args = parser.parse_args()

    version = validate_version(args.version)
    api_url, api_origin = validate_api_url(args.api_url)
    commit, epoch, dirty = git_metadata(args.allow_dirty)
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(prefix="vade-release-") as tmp:
        stage = Path(tmp)
        server_root = stage_server(stage, version, commit, epoch, dirty, args.goos, args.goarch)
        chrome_root = stage_chrome(stage, version, api_url, api_origin)
        server_artifact = output / f"vade-server-{version}-{args.goos}-{args.goarch}.tar.gz"
        chrome_artifact = output / f"vade-chrome-{version}.zip"
        tar_gz_directory(server_root, server_artifact, epoch)
        zip_directory(chrome_root, chrome_artifact)

    metadata_path = output / "release-metadata.json"
    write_json(metadata_path, {
        "version": version, "git_commit": commit, "git_dirty": dirty,
        "source_date_epoch": epoch, "api_url": api_url, "api_origin": api_origin,
        "goos": args.goos, "goarch": args.goarch,
        "server_artifact": server_artifact.name, "chrome_artifact": chrome_artifact.name,
    })
    artifacts = [server_artifact, chrome_artifact, metadata_path]
    checksum_path = output / "SHA256SUMS"
    checksum_path.write_text("".join(f"{sha256(path)}  {path.name}\n" for path in artifacts), encoding="utf-8")
    print(f"release_version={version}")
    print(f"server_artifact={server_artifact}")
    print(f"chrome_artifact={chrome_artifact}")
    print(f"checksums={checksum_path}")


if __name__ == "__main__":
    main()
