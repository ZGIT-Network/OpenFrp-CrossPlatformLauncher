import os
import subprocess
import tempfile
import unittest
from pathlib import Path


class LinuxBundleTest(unittest.TestCase):
    def run_build(self, *errors):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for i, error in enumerate(errors, 1):
                (root / str(i)).write_text(error)
            for name, body in {
                "npm": """echo "$4" >> calls
test "$5" = --ci && test "$6" = --config && test "$7" = 'test config' || exit 2
n=$(wc -l < calls)
if test -e "$n"; then cat "$n" >&2; exit 17; fi""",
                "sleep": "exit 0",
            }.items():
                tool = root / name
                tool.write_text("#!/bin/bash\n" + body + "\n")
                tool.chmod(0o755)
            script = Path(__file__).resolve().parents[1] / "scripts" / "build-linux.sh"
            result = subprocess.run(
                ["bash", str(script), "--config", "test config"], cwd=root,
                env={**os.environ, "PATH": tmp + os.pathsep + os.environ["PATH"]},
                capture_output=True, timeout=5,
            )
            return result.returncode, (root / "calls").read_text().splitlines()

    failure = ("failed to bundle project: `https://raw.githubusercontent.com/tauri-apps/"
               "linuxdeploy-plugin-gstreamer/master/linuxdeploy-plugin-gstreamer.sh: status code 503`")

    def test_retries_only_the_bundle(self):
        self.assertEqual(self.run_build(), (0, ["build"]))
        self.assertEqual(self.run_build(self.failure), (0, ["build", "bundle"]))

    def test_retries_are_limited(self):
        self.assertEqual(self.run_build(*[self.failure] * 3), (17, ["build", "bundle", "bundle"]))

    def test_permanent_errors_stop_immediately(self):
        for failure in ("compilation failed", "signing failed", self.failure.replace("503", "404")):
            self.assertEqual(self.run_build(failure), (17, ["build"]))
        self.assertEqual(self.run_build(self.failure, "signing failed"), (17, ["build", "bundle"]))
