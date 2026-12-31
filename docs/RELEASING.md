# Publishing HomeLedger

[Latest release](https://github.com/TastingRogue/HomeLedger/releases/latest) · [Installation and upgrades](INSTALLATION.md#upgrading) · [Commit conventions](../CONTRIBUTING.md#commit-messages-and-releases)

## ZimaOS catalog

Stable Docker releases update the image in [the Compose template](compose.zimaos.yaml).
After publication, the release workflow calls Deploy GitHub Pages with the updated
main branch. Betas, rehearsals and Windows-only releases leave the live catalog alone.
Pages builds the [v2 store](https://www.zimaspace.com/docs/developer/app-store-create-from-scratch)
alongside the localized site. Verify the [published index](https://tastingrogue.github.io/HomeLedger/zimaos-store/index.json)
against the Docker tag. If deployment fails after publication, rerun Deploy GitHub
Pages from main without creating another release.

## Automatic releases

A push to main, including a merged pull request, starts [Main checks and automatic release](https://github.com/TastingRogue/HomeLedger/actions/workflows/main.yml). The workflow checks the changes since the stable tag matching the root package version. Use conventional commit subjects, including the final title when squashing a pull request.

| Commit example | Result |
| --- | --- |
| `fix(accounts): restore balance` | Patch |
| `feat: link savings accounts` | Minor |
| `feat!:` with a description or a `BREAKING CHANGE:` footer | Manual Major required |
| `chore:`, `ci:`, `test:`, `docs:` or unrecognized subjects | No increment |

The highest pending increment wins. Documentation-only commits never request a release. A later push restarts the ten-minute quiet period for pending fixes and features. A runner waits during that period. An outdated build cannot advance main. The release commit is excluded from the next version calculation.

For automatic patch and minor releases, the versioned candidate runs CI once, then builds Windows x64 and both Docker architectures. Other pushes run ordinary CI and update only the development image when runtime files change. Pull requests keep their checks. Pages deploys independently. Docker `latest` follows stable Docker releases, `main` follows validated main builds, and `develop` follows the development branch.

### Automatic dependency repairs

On pushes to main without an automatic release (including major changes awaiting approval), the decision job audits all three lockfiles before installation. CI applies the exact repair patch before testing. Only after CI passes does a separate job commit the lockfiles and any updated overrides with the built-in GitHub token. The push is fast-forward only and does not trigger another push workflow. If main advances, the newer run handles the audit. Development images use the repaired commit. Pull requests and develop still run read-only checks.

During `plan`, manual and automatic releases audit the application and its production dependencies. Windows releases also check the desktop build tools and the dependencies shipped in the installer. This runs before CI and packaging, with no daily job.

When an audit finds a problem, the workflow runs `npm audit fix --package-lock-only --ignore-scripts` in a temporary directory and audits the result again. Compatible fixes travel in the same patch as the version change. CI and packaging use that patch, and the stable release commit saves the repaired lockfiles on `main`. Rehearsals leave the repository unchanged.

If a finding remains for `glob` or `minimatch`, the workflow can try the next major once for the affected transitive override. Desktop packaging scopes the glob change to Electron ASAR and preserves legacy consumers. The workflow retries from the original lockfile and verifies the resolved versions and audit results for every selected target before writing the patch. CI checks Fastify file serving and tests affected desktop dependencies in isolated installs, including an ASAR packaging check when the toolchain changes.

Other major upgrades, unresolved findings and failed compatibility checks require manual review. The workflow never uses `--force` or publishes a candidate with an incomplete audit. The existing reviewed build-only exception still applies only to the application tooling.

### Example timeline

Suppose the current stable version is `1.7.1`. At 10:00 a fix lands on `main`.
At 10:06 a feature merges. The timer restarts and the candidate becomes
`1.8.0`. If there are no further pushes, checks start around 10:16. The release
appears only after the builds and verification finish. A documentation change
during the wait restarts the timer and keeps the pending feature.

### What to check in Actions

| Stage | Expected result |
| --- | --- |
| `decide` | The job summary explains the version decision. |
| `quality` and `development-image` | Ordinary CI runs when no automatic release is scheduled. The image job runs only for relevant changes. |
| `quiet-period` and `release` | Pending patches and features use the shared release workflow, including its own CI. A newer push can cancel the wait. |
| `publish` and `notify` | A standard stable run verifies Windows downloads and Docker platforms, then links the release in completed issues. |

Skipped jobs on the other path are expected. A breaking change blocks automatic
publication until a maintainer runs **Create Release** with **major**. Review
backup compatibility before doing so. GitHub Pages has its own deployment and
can publish documentation without changing the app version.

## Manual releases

Open [Create Release](https://github.com/TastingRogue/HomeLedger/actions/workflows/release.yml), choose **Run workflow**, keep **main**, and choose **patch**, **minor**, or **major**. Leave Windows, Docker and notifications selected for a normal release. Check **Rehearsal only** to build and test without publishing. Use **Publish as beta** for a numbered prerelease that leaves main, latest and issue comments unchanged.

The equivalent command for a stable minor release is:

```sh
gh workflow run release.yml --ref main -f version_type=minor
```

Add `-f dry_run=true` for a rehearsal or `-f prerelease=true` for a beta. Follow the run in Actions. The summary shows the version and notes. The rehearsal uploads temporary build artifacts, not a GitHub release.

## Before launching

- Put highlights under `## [Unreleased]` in CHANGELOG.md. Lead with the benefit, show where to find the feature, and mention any upgrade steps. These notes take priority.
- If that section is empty, the workflow groups non-merge commits by change type. An optional one-line `Release-note:` in a commit body replaces the subject for readers. For example, `Release-note: Preview your new account balances in Settings → Exchange rates before saving.` Keep issue-closing references on separate lines.
- Run `node scripts/release.mjs preview` for a local draft (patch by default, set `BUMP` for another increment), or `node scripts/release.mjs preview 1.13.0` for a changelog entry. Set `WINDOWS=false` or `DOCKER=false` to omit a platform. Preview does not contact GitHub, look up issues, publish files or modify a release.
- Include one closing reference per resolved issue in commit messages, e.g. `Fixes #42`. Only completed issues in this repository receive a release link. Re-running notification skips existing markers.
- Keep the Docker Hub credentials DOCKER_USERNAME and DOCKER_PASSWORD configured. The repository token needs permission to publish releases and push to main and version tags. Branch protections still apply.
- A major increment changes backup compatibility. Review the migration path before choosing major.
- Windows x64 builds are unsigned. macOS and Linux desktop previews remain separate. A Docker-only run omits Windows assets. A Windows-only stable run does not update Docker Hub or its latest image.

## Docker Hub overview

Each successful stable Docker release syncs the [overview](DOCKER_HUB.md) and the short description from [the workflow](../.github/workflows/docker-hub.yml). Edit these files on GitHub to keep changes across releases. Beta, Windows-only and rehearsal runs skip this step.

To refresh just the listing, open **Actions → Update Docker Hub overview → Run workflow** on `main`. This uses the existing Docker Hub credentials and leaves image tags unchanged. If this step fails, check that the credentials allow repository description updates and rerun the overview workflow separately.

If Docker Hub rejects the overview PATCH with HTTP 403, check repository access and the [description action's token requirements](https://github.com/peter-evans/dockerhub-description#action-inputs). Set a separate `DOCKER_HUB_DESCRIPTION_TOKEN` Actions secret for the Docker Hub user with read, write and delete access. Only the overview step uses this token. Image builds still use `DOCKER_PASSWORD`, which also serves as the fallback for the overview.

An overview publication error after a release produces a warning and a job summary. Manual overview runs still fail on errors so maintainers can confirm the fix independently.

## Recovery

If main changes during testing, start a fresh run. If a build fails before publication, fix the cause and start again. If publication fails after the tag is pushed, inspect the draft, tag, Docker manifest and downloads before making another release. Never overwrite a published tag. If only notifications fail, use **Re-run failed jobs**. Docker Hub and GitHub are separate services, so a failure in one cannot roll back a publication in the other.
