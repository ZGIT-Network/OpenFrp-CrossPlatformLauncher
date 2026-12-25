"""Offline regression tests for CI asset collection and updater compatibility."""

import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from scripts import release


class ReleaseTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.artifacts = self.root / "artifacts"
        self.out = self.root / "release"
        self.tag = "v" + release.VERSION
        self.mirror = "https://mirror.example/ofcpl/"

    def build(self, signed=True):
        for platform in release.ASSETS:
            folder = self.root / "build" / platform
            for relative, _, _ in release.files_for(platform, signed):
                path = folder / relative
                path.parent.mkdir(exist_ok=True, parents=True)
                path.write_text(platform + "/" + relative)
            release.stage(platform, folder, self.artifacts / platform, signed)

    def test_signed_release(self):
        self.build()
        # A real build checks the embedded public key with minisign. Here the fake
        # signature identifies the exact platform and source file that supplied it.
        def signature(path):
            return path.with_name(path.name + ".sig").read_text()

        with patch.object(release, "verify_signature", side_effect=signature), \
                patch.object(release, "release_notes", return_value="notes"):
            release.assemble(self.artifacts, self.out, self.tag, self.mirror)
        manifest = (self.out / "latest.json").read_bytes()
        self.assertEqual(manifest, (self.out / "update.json").read_bytes())
        data = json.loads(manifest)
        self.assertEqual(data["version"], release.VERSION)
        expected = {
            "windows-x86_64": "windows-x64.msi",
            "windows-x86_64-msi": "windows-x64.msi",
            "windows-x86_64-nsis": "windows-x64-setup.exe",
            "windows-aarch64": "windows-arm64.msi",
            "windows-aarch64-msi": "windows-arm64.msi",
            "windows-aarch64-nsis": "windows-arm64-setup.exe",
            "linux-x86_64": "linux-x64.AppImage",
            "linux-x86_64-appimage": "linux-x64.AppImage",
            "linux-x86_64-deb": "linux-x64.deb",
            "android-aarch64": "android-arm64.apk",
            **{f"darwin-{arch}{suffix}": "macos-universal.app.tar.gz"
               for arch in ("x86_64", "aarch64") for suffix in ("", "-app")},
        }
        self.assertEqual(data["platforms"].keys(), expected.keys())
        prefix = f"OpenFrp-CPL_{release.VERSION}_"
        for target, suffix in expected.items():
            item = data["platforms"][target]
            self.assertEqual(item["url"], f"{self.mirror}{self.tag}/{prefix}{suffix}")
            self.assertEqual(item["signature"], (self.out / (prefix + suffix)).read_text() + ".sig")
        self.assertEqual(len(list(self.out.glob("*.dmg"))), 1)
        self.assertEqual(len(list(self.out.glob("*-portable.exe"))), 2)
        self.assertTrue((self.out / (prefix + "linux-x64.rpm")).is_file())
        sums = (self.out / "SHA256SUMS").read_text().splitlines()
        self.assertEqual(len(sums), len(list(self.out.iterdir())) - 1)
        for line in sums:
            digest, name = line.split("  ")
            self.assertEqual(digest, hashlib.sha256((self.out / name).read_bytes()).hexdigest())

    def test_preview_never_generates_updater_metadata(self):
        self.build(signed=False)
        release.assemble(self.artifacts, self.out, None, self.mirror)
        self.assertTrue(list(self.out.glob("*-debug.apk")))
        self.assertFalse(list(self.out.glob("*.sig")))
        self.assertFalse(list(self.out.glob("*.json")))

    def test_missing_signature(self):
        self.build()
        next((self.artifacts / "windows-x64").glob("*.sig")).unlink()
        with self.assertRaisesRegex(ValueError, "missing"):
            release.assemble(self.artifacts, self.out, self.tag, self.mirror)

    def test_unexpected_artifact(self):
        self.build(signed=False)
        (self.artifacts / "linux-x64" / "stale.deb").write_bytes(b"stale")
        with self.assertRaisesRegex(ValueError, "unexpected"):
            release.assemble(self.artifacts, self.out, None, self.mirror)

    def test_invalid_signature(self):
        self.build()
        with self.assertRaises(ValueError):
            release.assemble(self.artifacts, self.out, self.tag, self.mirror)
        self.assertFalse((self.out / "latest.json").exists())

    def test_empty_file(self):
        path = self.root / "empty"
        path.touch()
        with self.assertRaisesRegex(ValueError, "empty"):
            release.copy_asset(path, self.out)

    def test_bad_version_and_mirror(self):
        with self.assertRaisesRegex(ValueError, "Expected"):
            release.check_version("v0.0.0-wrong")
        for base in ["http://mirror.example", "https://", "https://mirror.example/?x=1"]:
            with self.assertRaisesRegex(ValueError, "HTTPS"):
                release.assemble(self.artifacts, self.out, self.tag, base)
