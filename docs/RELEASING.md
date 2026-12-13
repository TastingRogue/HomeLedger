# Publishing HomeLedger

Open [Create Release](https://github.com/TastingRogue/HomeLedger/actions/workflows/release.yml), choose **Run workflow**, keep **main**, and choose **patch**, **minor**, or **major**. Leave Windows, Docker and notifications selected for a normal release. Check **Rehearsal only** to build and test without publishing. Use **Publish as beta** for a numbered prerelease that leaves main, latest and issue comments unchanged.

The equivalent command for a stable minor release is:

```sh
gh workflow run release.yml --ref main -f version_type=minor
```

Add `-f dry_run=true` for a rehearsal or `-f prerelease=true` for a beta. Follow the run in Actions. The summary shows the version and notes. The rehearsal uploads temporary build artifacts, not a GitHub release.

## Before launching

- Keep user-facing notes under `## [Unreleased]` in CHANGELOG.md. When empty, the workflow uses non-merge commit subjects since the last stable tag.
- Include one closing reference per resolved issue in commit messages, e.g. `Fixes #42`. Only completed issues in this repository receive a release link. Re-running notification skips existing markers.
- Keep the Docker Hub credentials DOCKER_USERNAME and DOCKER_PASSWORD configured. The repository token needs permission to publish releases and push to main and version tags. Branch protections still apply.
- A major increment changes backup compatibility. Review the migration path before choosing major.
- Windows x64 builds are unsigned. macOS and Linux desktop previews remain separate. A Docker-only run omits Windows assets. A Windows-only stable run does not update Docker Hub or its latest image.

## Recovery

If main changes during testing, start a fresh run. If a build fails before publication, fix the cause and start again. If publication fails after the tag is pushed, inspect the draft, tag, Docker manifest and downloads before making another release. Never overwrite a published tag. If only notifications fail, use **Re-run failed jobs**. Docker Hub and GitHub are separate services, so a failure in one cannot roll back a publication in the other.
