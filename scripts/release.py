"""Stage Tauri bundles and assemble one complete OpenFrp release (Python 3.11+)."""

import argparse
import base64
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import tomllib
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
TAURI = json.loads((ROOT / "src-tauri/tauri.conf.json").read_text(encoding="utf8"))
VERSION = TAURI["version"]
PRODUCT = TAURI["productName"]
DEFAULT_MIRROR = "https://staticassets.naids.com/ofcpl"


@dataclass(frozen=True)
class Asset:
    source: str
    suffix: str
    # Only updater payloads have signatures. Keep Tauri's default and package-specific keys.
    targets: tuple[str, ...] = ()


def windows(arch, target):
    stem = f"{PRODUCT}_{VERSION}_{arch}"
    key = f"windows-{target}"
    return [
        Asset(f"bundle/msi/{stem}_zh-CN.msi", ".msi", (key, f"{key}-msi")),
        Asset(f"bundle/nsis/{stem}-setup.exe", "-setup.exe", (f"{key}-nsis",)),
        Asset("openfrp_cpl.exe", "-portable.exe"),
    ]


ASSETS = {
    "windows-x64": windows("x64", "x86_64"),
    "windows-arm64": windows("arm64", "aarch64"),
    "linux-x64": [
        Asset(f"bundle/appimage/{PRODUCT}_{VERSION}_amd64.AppImage", ".AppImage",
              ("linux-x86_64", "linux-x86_64-appimage")),
        Asset(f"bundle/deb/{PRODUCT}_{VERSION}_amd64.deb", ".deb", ("linux-x86_64-deb",)),
        Asset(f"bundle/rpm/{PRODUCT}-{VERSION}-1.x86_64.rpm", ".rpm"),
    ],
    "macos-universal": [
        Asset(f"bundle/dmg/{PRODUCT}_{VERSION}_universal.dmg", ".dmg"),
        Asset(f"bundle/macos/{PRODUCT}.app.tar.gz", ".app.tar.gz",
              ("darwin-x86_64", "darwin-aarch64", "darwin-x86_64-app", "darwin-aarch64-app")),
    ],
    "android-arm64": [Asset("release/app-universal-release.apk", ".apk", ("android-aarch64",))],
}


def check_version(tag):
    package = json.loads((ROOT / "package.json").read_text(encoding="utf8"))
    cargo = tomllib.loads((ROOT / "src-tauri/Cargo.toml").read_text(encoding="utf8"))
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:-[\w.-]+)?", VERSION):
        raise ValueError(f"Invalid version: {VERSION}")
    if VERSION != package["version"] or VERSION != cargo["package"]["version"]:
        raise ValueError("Versions in package.json, Cargo.toml and tauri.conf.json must match")
    if tag is not None and tag != f"v{VERSION}":
        raise ValueError(f"Expected v{VERSION}, got {tag}")


def release_notes():
    changelog = (ROOT / "CHANGELOG.md").read_text(encoding="utf8")
    sections = re.split(r"^## (.+)$", changelog, flags=re.M)
    for heading, notes in zip(sections[1::2], sections[2::2]):
        if heading.strip() == f"v{VERSION}" and notes.strip():
            return notes.strip()
    raise ValueError(f"Missing release notes for v{VERSION}")


def files_for(platform, signed):
    for asset in ASSETS[platform]:
        if not signed and asset.suffix == ".app.tar.gz":
            continue  # Tauri does not generate the updater archive in preview builds.
        if not signed and platform == "android-arm64":
            asset = Asset("debug/app-universal-debug.apk", "-debug.apk")
        name = f"OpenFrp-CPL_{VERSION}_{platform}{asset.suffix}"
        yield asset.source, name, asset.targets if signed else ()
        if signed and asset.targets:
            yield asset.source + ".sig", name + ".sig", ()


def copy_asset(source, destination):
    if source.is_symlink() or not source.is_file() or not source.stat().st_size:
        raise ValueError(f"Missing or empty artifact: {source}")
    if destination.exists():
        raise ValueError(f"Duplicate artifact: {destination}")
    shutil.copyfile(source, destination)
    if destination.suffix == ".AppImage":
        destination.chmod(0o755)


def stage(platform, source, out, signed):
    out.mkdir(parents=True, exist_ok=True)
    for relative, name, _ in files_for(platform, signed):
        copy_asset(source / relative, out / name)


def verify_signature(path):
    signature = path.with_name(path.name + ".sig").read_text(encoding="ascii").strip()
    with tempfile.TemporaryDirectory() as folder:
        key, sig = Path(folder) / "public.key", Path(folder) / "payload.minisig"
        key.write_bytes(base64.b64decode(TAURI["plugins"]["updater"]["pubkey"], validate=True))
        sig.write_bytes(base64.b64decode(signature, validate=True))
        subprocess.run(["minisign", "-Vm", path, "-p", key, "-x", sig, "-q"], check=True)
    return signature


def assemble(source, out, tag, mirror):
    check_version(tag)
    signed = tag is not None
    mirror = mirror.rstrip("/")
    url = urlsplit(mirror)
    if signed and (url.scheme != "https" or not url.hostname or url.username is not None
                   or url.query or url.fragment or any(c.isspace() for c in mirror)):
        raise ValueError("OFCPL_MIRROR_BASE must be an HTTPS base URL")
    out.mkdir(parents=True, exist_ok=False)
    platforms = {}
    for platform in ASSETS:
        folder = source / platform
        files = list(files_for(platform, signed))
        expected = {name for _, name, _ in files}
        actual = {p.name for p in folder.iterdir()}
        if expected != actual:
            raise ValueError(f"{platform}: missing {expected - actual}, unexpected {actual - expected}")
        for _, name, targets in files:
            copy_asset(folder / name, out / name)
            if targets:
                signature = verify_signature(folder / name)
                for key in targets:
                    if key in platforms:
                        raise ValueError(f"Duplicate updater target: {key}")
                    platforms[key] = {"url": f"{mirror}/{tag}/{name}", "signature": signature}

    if signed:
        manifest = json.dumps({
            "version": VERSION, "notes": release_notes(),
            "pub_date": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "platforms": platforms,
        }, ensure_ascii=False, indent=2) + "\n"
        for filename in ("latest.json", "update.json"):
            (out / filename).write_text(manifest, encoding="utf8")
    with (out / "SHA256SUMS").open("x", encoding="ascii", newline="\n") as sums:
        for path in sorted(out.iterdir()):
            if path.name != "SHA256SUMS":
                with path.open("rb") as data:
                    sums.write(f"{hashlib.file_digest(data, 'sha256').hexdigest()}  {path.name}\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    check = commands.add_parser("check")
    collect = commands.add_parser("stage")
    collect.add_argument("platform", choices=ASSETS)
    combine = commands.add_parser("assemble")
    for command in (check, collect, combine):
        command.add_argument("--tag", help="Omit for unsigned preview builds")
    for command in (collect, combine):
        command.add_argument("source", type=Path)
        command.add_argument("out", type=Path)
    combine.add_argument("--mirror", default=DEFAULT_MIRROR)
    combine.add_argument("--notes", type=Path)
    args = parser.parse_args()
    check_version(args.tag)
    if args.tag:
        release_notes()
    if args.command == "stage":
        stage(args.platform, args.source, args.out, args.tag is not None)
    elif args.command == "assemble":
        assemble(args.source, args.out, args.tag, args.mirror)
        if args.notes and args.tag:
            args.notes.write_text(release_notes(), encoding="utf8")


if __name__ == "__main__":
    main()
