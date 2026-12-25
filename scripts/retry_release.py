"""Retry a Release job only when GitHub failed to allocate its hosted runner."""

import json
import os
import subprocess

MAX_ATTEMPTS = 3
NO_RUNNER = "The job was not acquired by Runner of type hosted even after multiple attempts"


def api(path, *, post=False):
    command = ["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"]
    if post:
        subprocess.run([*command, "--method", "POST"], check=True)
    else:
        return json.loads(subprocess.check_output(command))


def retry(run_id, expected_attempt=None):
    path = f"actions/runs/{run_id}"
    run = api(path)
    attempt = run["run_attempt"]
    if (run["path"] != ".github/workflows/release.yml"
            or run["event"] not in ("push", "workflow_dispatch")
            or run["head_repository"]["full_name"] != os.environ["GITHUB_REPOSITORY"]
            or run["status"] != "completed" or run["conclusion"] != "failure"
            or (expected_attempt is not None and attempt != expected_attempt)
            or attempt >= MAX_ATTEMPTS):
        return "Run is ineligible, superseded or out of retries."

    jobs = api(f"{path}/attempts/{attempt}/jobs?per_page=100")
    failed = [j for j in jobs["jobs"] if j["conclusion"] not in ("success", "skipped")]
    if jobs["total_count"] != len(jobs["jobs"]) or len(failed) != 1:
        return "Expected exactly one unsuccessful job and a complete job list."

    job = failed[0]
    if (job["conclusion"] not in ("cancelled", "failure")
            or job["runner_id"] or job["runner_name"] or job["steps"]):
        return "The job acquired a runner or started executing."

    annotations = api(f"check-runs/{job['id']}/annotations")
    if not any(a["message"].startswith(NO_RUNNER) for a in annotations):
        return "GitHub did not report a hosted runner allocation failure."

    # A maintainer may already have retried the job while we checked the annotations.
    latest = api(path)
    if latest["run_attempt"] != attempt or latest["status"] != "completed":
        return "Another retry has already started."
    api(f"actions/jobs/{job['id']}/rerun", post=True)
    return f"Requested attempt {attempt + 1}/{MAX_ATTEMPTS} for run {run_id}, job {job['id']}."


if __name__ == "__main__":
    attempt = os.getenv("ATTEMPT")
    print(retry(int(os.environ["RUN_ID"]), int(attempt) if attempt else None))
