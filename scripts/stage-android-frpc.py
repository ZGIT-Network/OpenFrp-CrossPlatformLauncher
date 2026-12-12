"""Stage a remotely selected OpenFrp kernel for the Android APK."""

import hashlib
import io
import json
import os
from pathlib import Path
import re
import struct
import sys
import tarfile
from urllib.parse import urlsplit
from urllib.request import urlopen


SOFTWARE_FEEDS = (
    "https://api.openfrp.net/commonQuery/get?key=software",
    "https://ofapi.naids.com/commonQuery/get?key=software",
)
OPENFRP_SOURCES = {"staticassets.naids.com", "1dr.zyghit.cn", "r.zyghit.cn"}
MAX_BYTES = 32 * 1024 * 1024


def download(url, limit):
    if urlsplit(url).scheme != "https":
        raise ValueError("Frpc downloads require HTTPS")
    with urlopen(url, timeout=60) as response:
        if urlsplit(response.geturl()).scheme != "https":
            raise ValueError("Frpc download redirected away from HTTPS")
        result = response.read(limit + 1)
    if len(result) > limit:
        raise ValueError("Frpc download exceeded its size limit")
    return result


def fetch_official(filename):
    errors = []
    for feed in SOFTWARE_FEEDS:
        try:
            metadata = json.loads(download(feed, 1024 * 1024))["data"]
            version = metadata["latest"].strip("/")
            if not re.fullmatch(r"[A-Za-z0-9_.-]+", version) or version in {".", ".."}:
                raise ValueError("Invalid OpenFrp release path")
            for source in metadata["source"]:
                base = source["value"].rstrip("/")
                if urlsplit(base).hostname not in OPENFRP_SOURCES:
                    continue
                url = f"{base}/{version}/{filename}.tar.gz"
                try:
                    return download(url, MAX_BYTES), url
                except (OSError, ValueError) as error:
                    errors.append(f"{url}: {error}")
        except (OSError, ValueError, KeyError, TypeError) as error:
            errors.append(f"{feed}: {error}")
    raise ValueError("Could not fetch an official Frpc archive: " + "; ".join(errors))


def verify_elf(executable, flavor):
    if executable[:6] != b"\x7fELF\x02\x01":
        raise ValueError("Frpc must be a 64-bit little-endian ELF executable")
    executable_type, machine = struct.unpack_from("<HH", executable, 16)
    if machine != 183 or executable_type not in (2, 3):
        raise ValueError("Frpc must be an ARM64 ELF executable")
    header_offset = struct.unpack_from("<Q", executable, 32)[0]
    header_size, count = struct.unpack_from("<HH", executable, 54)
    if not count or header_size < 56 or header_offset + header_size * count > len(executable):
        raise ValueError("Invalid Frpc ELF program headers")
    has_load = False
    has_dynamic = False
    interpreter = None
    for index in range(count):
        kind, _, offset, _, _, length = struct.unpack_from(
            "<IIQQQQ", executable, header_offset + index * header_size,
        )
        if offset + length > len(executable):
            raise ValueError("Invalid Frpc ELF segment")
        has_load |= kind == 1
        has_dynamic |= kind == 2
        if kind == 3:
            interpreter = executable[offset:offset + length].rstrip(b"\0")
    if not has_load:
        raise ValueError("Frpc has no loadable ELF segment")
    if interpreter is not None and (executable_type != 3 or interpreter != b"/system/bin/linker64"):
        raise ValueError("Frpc requires a dynamic loader unavailable on Android")
    if executable_type == 2 and (flavor != "linux" or has_dynamic):
        raise ValueError("Only the explicit Linux fallback may use a static non-PIE executable")


def main():
    flavor = os.getenv("OFCPL_ANDROID_FRPC_FLAVOR") or "android"
    if flavor not in {"android", "linux"}:
        raise ValueError("OFCPL_ANDROID_FRPC_FLAVOR must be android or linux")
    filename = f"frpc_{flavor}_arm64"

    local_archive = os.getenv("OFCPL_ANDROID_FRPC_ARCHIVE")
    custom_url = os.getenv("OFCPL_ANDROID_FRPC_URL")
    expected_hash = os.getenv("OFCPL_ANDROID_FRPC_SHA256", "").strip().lower()
    if local_archive:
        source = local_archive
        with open(local_archive, "rb") as file:
            compressed = file.read(MAX_BYTES + 1)
    elif custom_url:
        if urlsplit(custom_url).hostname not in OPENFRP_SOURCES and not expected_hash:
            raise ValueError("A SHA-256 digest is required for an alternate download host")
        source = custom_url
        compressed = download(custom_url, MAX_BYTES)
    else:
        compressed, source = fetch_official(filename)

    digest = hashlib.sha256(compressed).hexdigest()
    if len(compressed) > MAX_BYTES or (expected_hash and expected_hash != digest):
        raise ValueError("Frpc archive failed its integrity check")

    with tarfile.open(fileobj=io.BytesIO(compressed), mode="r:gz") as archive:
        entries = [
            member for member in archive
            if member.isfile() and Path(member.name).name in {filename, "frpc"}
        ]
        if len(entries) != 1 or not 64 <= entries[0].size <= MAX_BYTES:
            raise ValueError("Invalid Frpc executable in the archive")
        with archive.extractfile(entries[0]) as file:
            executable = file.read()
    verify_elf(executable, flavor)

    output = Path(sys.argv[1])
    output.parent.mkdir(parents=True, exist_ok=True)
    if not output.is_file() or output.read_bytes() != executable:
        output.write_bytes(executable)
    print(f"Staged {filename} from {source} (archive SHA-256: {digest})")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, struct.error, tarfile.TarError) as error:
        raise SystemExit(str(error)) from error
