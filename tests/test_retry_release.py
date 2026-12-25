import os
import unittest
from unittest.mock import call, patch

from scripts import retry_release as retry


class RetryReleaseTest(unittest.TestCase):
    def setUp(self):
        self.enterContext(patch.dict(os.environ, GITHUB_REPOSITORY="owner/cpl"))
        self.run_info = dict(path=".github/workflows/release.yml", event="push",
                             head_repository={"full_name": "owner/cpl"}, status="completed",
                             conclusion="failure", run_attempt=1)
        self.job = dict(id=42, conclusion="cancelled", runner_id=0, runner_name="", steps=[])
        self.jobs = [self.job, {"conclusion": "success"}, {"conclusion": "skipped"}]
        self.annotations = [{"message": retry.NO_RUNNER}]

    def check(self, should_retry=False, *, expected=1, latest=None, total=None):
        with patch.object(retry, "api", side_effect=[
            self.run_info, {"total_count": total or len(self.jobs), "jobs": self.jobs},
            self.annotations, latest or self.run_info, None,
        ]) as api:
            retry.retry(123, expected)
            posts = [c for c in api.call_args_list if c.kwargs.get("post")]
            self.assertEqual(posts, [call("actions/jobs/42/rerun", post=True)] if should_retry else [])

    def test_only_retry_the_unallocated_job(self):
        self.check(True)
        self.run_info.update(event="workflow_dispatch", run_attempt=2)
        self.check(True, expected=2)
        self.check(True, expected=None)
        self.run_info.update(run_attempt=3)
        self.check(expected=3)
        self.check(expected=None)

    def test_ignore_other_runs_and_manual_cancellation(self):
        for change in (dict(path=".github/workflows/main.yml"), dict(event="pull_request"),
                       dict(head_repository={"full_name": "other/cpl"}), dict(status="queued"),
                       dict(conclusion="cancelled"), dict(conclusion="success")):
            with self.subTest(change=change), patch.dict(self.run_info, change):
                self.check()

    def test_never_retry_build_errors_or_ambiguous_cancellations(self):
        for change in (dict(steps=[{"name": "Build"}]), dict(runner_id=1),
                       dict(runner_name="hosted"), dict(conclusion="timed_out")):
            with self.subTest(change=change), patch.dict(self.job, change):
                self.check()
        self.annotations = [{"message": "The operation was canceled."}]
        self.check()
        self.annotations = []
        self.check()

    def test_skip_incomplete_and_mixed_results(self):
        self.check(total=101)
        self.jobs.append({"conclusion": "failure"})
        self.check()

    def test_skip_stale_events_and_concurrent_retries(self):
        self.check(expected=2)
        self.check(latest={**self.run_info, "run_attempt": 2})
        self.check(latest={**self.run_info, "status": "queued"})
