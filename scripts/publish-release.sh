#!/usr/bin/env bash
set -euo pipefail
tag="v$VERSION"
image=irving1flores/homeledger
git apply --index release-plan/version.patch
git diff --cached --check
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git commit -m "chore: release $tag"
candidate=$(git rev-parse HEAD)
git fetch origin main --tags
test "$(git rev-parse FETCH_HEAD)" = "$GITHUB_SHA" || { echo 'main changed during the build. Start a new run.'; exit 1; }
if git rev-parse --verify --quiet "refs/tags/$tag"; then
  echo "Tag $tag already exists"
  exit 1
fi
if [[ "$DRY_RUN" == true ]]; then
  echo "Rehearsal passed for $tag. No changes published." >> "$GITHUB_STEP_SUMMARY"
  exit 0
fi

assets=()
if [[ "$WINDOWS" == true ]]; then
  assets=("assets/HomeLedger-$VERSION-win-x64.exe" "assets/HomeLedger-$VERSION-windows-source-materials.zip" assets/SHA256SUMS.txt)
fi
flags=(--latest)
refs=(HEAD:refs/heads/main)
if [[ "$BETA" == true ]]; then
  flags=(--prerelease --latest=false)
  refs=()
fi

# Reserve a private draft before publishing any refs. Never edit another run's draft.
gh release create "$tag" --draft --target "$GITHUB_SHA" --title "HomeLedger $tag" --notes-file release-plan/notes.md
draft=$(gh release view "$tag" --json databaseId,isDraft --jq 'select(.isDraft) | .databaseId')
[[ "$draft" =~ ^[0-9]+$ ]]
trap 'gh api -X DELETE "repos/{owner}/{repo}/releases/$draft" || true' EXIT
if [[ "$WINDOWS" == true ]]; then
  gh release upload "$tag" "${assets[@]}"
  gh release view "$tag" --json assets --jq '.assets[].name' | sort > uploaded.txt
  printf '%s\n' "${assets[@]##*/}" | sort | diff - uploaded.txt
fi
if [[ "$DOCKER" == true ]]; then
  sources=()
  for file in digests/*; do
    digest=${file##*/}
    [[ "$digest" =~ ^[a-f0-9]{64}$ ]] || exit 1
    sources+=("$image@sha256:$digest")
  done
  test "${#sources[@]}" = 2
  docker buildx imagetools create -t "$image:$VERSION" "${sources[@]}"
  docker buildx imagetools inspect "$image:$VERSION" --raw | jq -e '
    [.manifests[].platform | select(.os=="linux") | .architecture] | unique == ["amd64","arm64"]'
fi
git tag "$tag" "$candidate"
git push --atomic origin "${refs[@]}" "refs/tags/$tag"
trap - EXIT
gh release edit "$tag" --target "$candidate" --draft=false "${flags[@]}"
if [[ "$DOCKER" == true && "$BETA" == false ]]; then
  docker buildx imagetools create -t "$image:latest" -t "$image:${VERSION%.*}" -t "$image:main" "$image:$VERSION"
fi
url="https://github.com/$GITHUB_REPOSITORY/releases"
curl -fsSL --retry 5 --retry-all-errors "$url/tag/$tag" -o /dev/null
for file in "${assets[@]}"; do
  curl -fsSL --retry 5 --retry-all-errors "$url/download/$tag/${file##*/}" -o "$file.public"
  cmp "$file" "$file.public"
done
echo "Published and verified [$tag]($url/tag/$tag)" >> "$GITHUB_STEP_SUMMARY"
