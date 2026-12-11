# Docker guide

Docker instructions are maintained in these guides:

- [Installation, configuration and upgrades](docs/INSTALLATION.md)
- [HTTPS, consistent backups and restoration](docs/DEPLOYMENT.md)
- [Local development and rebuilding](CONTRIBUTING.md#setup)

The production image serves the app and API on port 3000. The repository's
Compose configuration is for development: services are `backend` (3000) and
`frontend` (5173).

```bash
# Development Compose, from the repository root
docker compose ps
docker compose logs -f backend frontend
docker compose restart backend

# Standalone production container named homeledger
docker logs -f homeledger
```

## Data permissions

The application runs as `node` (UID/GID 1000). At startup, the entrypoint briefly
runs as root to prepare the data directory, its `backups` directory and known
database/snapshot files, then drops privileges before launching the app. This
also handles bind mounts created by Docker or NAS dashboards as root-owned
folders. It does not recursively change ownership of unrelated host files.

An explicit `--user` / Compose `user:` setting skips automatic permission repair.
For host-managed permissions, inspect the image's numeric user/group with
`docker run --rm --entrypoint id irving1flores/homeledger:latest node` and grant
that user write access to the mounted data directory on the host. Stop the app
before changing ownership. Apply changes only to the verified data directory;
do not change it to `root:root` or make it world-writable. Host ACLs and Docker
Desktop file sharing may also control access. The `backups` directory needs
read, write **and traverse** access; directory write access is also required to
delete snapshots. A writable database alone does not prove backups can work.

For ZimaOS, keep the bind mount `/DATA/AppData/HomeLedger/data:/data` and recreate
the container with the updated image. If the host filesystem disallows `chown`
(for example, some network shares), grant access through the host's ACLs and
run with `--user 1000:1000`. Do not delete or replace your data folder. Verify
**Backups → All users · Database → Create backup now**, download the result, and delete only a test
snapshot. Permission and disk-full errors now have specific messages in the UI.

Do not use `docker compose down -v` to troubleshoot: it deletes persistent data.
Use the deployment guide's backup procedure before replacing storage.
