#!/usr/bin/env bash
# Only the final job can write releases. Never replace an already published version.
set -euo pipefail
tag=${GITHUB_REF_NAME:?}
[[ "${GITHUB_REF:?}" == "refs/tags/$tag" ]]
python scripts/release.py check --tag "$tag"
test -s notes.md
test -s release_files/latest.json
cmp release_files/latest.json release_files/update.json

get_release() {
  # The tag endpoint excludes drafts. Include drafts when checking for retries.
  gh api --paginate "repos/${GITHUB_REPOSITORY:?}/releases?per_page=100" |
    jq -sc --arg tag "$tag" '[.[][] | select(.tag_name == $tag)] |
      if length > 1 then error("Multiple releases for this tag") else .[0] end'
}

existing=$(get_release)
if [[ "$existing" == null ]]; then
  gh release create "$tag" --verify-tag --draft --title "Beta $tag" --notes-file notes.md
else
  jq -e '.draft == true' <<< "$existing" >/dev/null || {
    echo "Refusing to overwrite published release $tag" >&2
    exit 1
  }
  # Don't silently mix assets from different packaging conventions.
  files=(release_files/*)
  jq -e --args '([.assets[].name] - $ARGS.positional | length) == 0' \
    "${files[@]##*/}" <<< "$existing" >/dev/null || {
    echo "Unexpected files in draft $tag" >&2
    exit 1
  }
  gh release edit "$tag" --title "Beta $tag" --notes-file notes.md
fi
gh release upload "$tag" release_files/* --clobber

# Compare every uploaded asset, including both manifests and SHA256SUMS.
get_release | jq -er 'if .draft then .assets[] | select(.state == "uploaded") |
  "\(.digest | ltrimstr("sha256:"))  \(.name)" else error("Expected a draft") end' |
  LC_ALL=C sort > "$RUNNER_TEMP/remote-assets"
(cd release_files && sha256sum -- *) | LC_ALL=C sort > "$RUNNER_TEMP/local-assets"
diff -u "$RUNNER_TEMP/local-assets" "$RUNNER_TEMP/remote-assets"
