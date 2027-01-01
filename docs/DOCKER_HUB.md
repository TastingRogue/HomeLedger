![HomeLedger — Self-hosted personal finance](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/docker-hub-banner.png)

**HomeLedger is a free, open-source personal finance manager.** Track budgets, receipts and [accounts in different currencies](https://tastingrogue.github.io/HomeLedger/multi-currency/) on your own server with one Docker container.

[Install HomeLedger](https://github.com/TastingRogue/HomeLedger/blob/main/docs/INSTALLATION.md) · [Watch the 22-second tour](https://tastingrogue.github.io/HomeLedger/#tour) · [User manual](https://github.com/TastingRogue/HomeLedger/blob/main/docs/USER_MANUAL.md)

[Latest release](https://github.com/TastingRogue/HomeLedger/releases/latest) · Linux amd64 / arm64 · [MIT](https://github.com/TastingRogue/HomeLedger/blob/main/LICENSE)

---

**Help keep HomeLedger free**

Already using HomeLedger? Star this image at the top of Docker Hub or [star the project on GitHub](https://github.com/TastingRogue/HomeLedger).

| [![Sponsor on GitHub](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/docker-sponsor.svg)](https://github.com/sponsors/TastingRogue)&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199; | [![Buy Me a Coffee](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/docker-coffee.svg)](https://buymeacoffee.com/TastingRogue)&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199;&#8199; | ![](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/docker-spacer.svg) |
| :--- | :--- | :--- |

## Two looks, one budget

**Normal** · Dark mode

[![HomeLedger in dark mode showing balances, spending and upcoming payments](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/screenshots/dashboard.jpg)](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/screenshots/dashboard.jpg)

**Cyberpunk** · High-contrast accents

[![Cyberpunk dashboard with cash flow and spending by category](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/screenshots/dashboard-cyberpunk.jpg)](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/screenshots/dashboard-cyberpunk.jpg)

Tap either screenshot to enlarge it. [See the mobile calendar](https://raw.githubusercontent.com/TastingRogue/HomeLedger/main/docs/screenshots/calendar-mobile.jpg).

## Start with Docker Compose

Using ZimaOS or CasaOS? [Set the HomeLedger icon or import the custom app template](https://github.com/TastingRogue/HomeLedger/blob/main/docs/INSTALLATION.md#homeledger-icon-on-zimaos-and-casaos).

In a new private folder, create a file named `compose.yaml` with the following contents. Change the currency and time zone before the first start.

```yaml
services:
  homeledger:
    image: irving1flores/homeledger:latest
    restart: unless-stopped
    ports:
      - "127.0.0.1:3000:3000"
    environment:
      JWT_SECRET: ${JWT_SECRET:?Set JWT_SECRET in .env}
      DEFAULT_LOCALE: en
      DISPLAY_CURRENCY: USD
      TZ: Etc/UTC
    volumes:
      - homeledger-data:/data

volumes:
  homeledger-data:
```

In the same folder, run this once in Bash with OpenSSL. It creates a private key and starts HomeLedger. If you already have a `.env` file, keep your existing key.

```bash
(
  umask 077
  set -C
  key=$(openssl rand -hex 32) || exit 1
  printf 'JWT_SECRET=%s\n' "$key" > .env
) && docker compose up -d
```

Open **http://localhost:3000** on the Docker host and register your first account. It becomes the administrator. This example restricts access to the host. For a remote server or NAS, see the [HTTPS and deployment guide](https://github.com/TastingRogue/HomeLedger/blob/main/docs/DEPLOYMENT.md).

[Prefer docker run or PowerShell?](https://github.com/TastingRogue/HomeLedger/blob/main/docs/INSTALLATION.md#docker-recommended-for-production)

## What you can do

- **Track spending.** Import bank files, categorize transactions with rules and attach receipts.
- **Plan the month.** Compare budgets with actual spending, track subscriptions and set savings goals.
- **See the bigger picture.** Follow balances, loans and net worth across accounts in different currencies.
- **Connect your tools.** Use [Home Assistant](https://github.com/TastingRogue/HomeLedger/blob/main/docs/HOME_ASSISTANT.md), the REST API or optional MCP integration.

Choose English, Spanish, Brazilian Portuguese, German, French, Italian, Dutch, Polish, Japanese, Simplified Chinese, Korean, Russian or Turkish. Switch between light, dark and Cyberpunk in Settings. [Explore the themes and mobile views](https://github.com/TastingRogue/HomeLedger/blob/main/docs/SCREENSHOTS.md).

## Updates and backups

Use `latest` for stable releases or pin a [specific image tag](https://hub.docker.com/r/irving1flores/homeledger/tags). Keep your private `.env` file and back up the **entire /data volume** before upgrading. It contains your database and attachments. Run these commands from the same folder:

```bash
docker compose pull
docker compose up -d
```

[Upgrade guide](https://github.com/TastingRogue/HomeLedger/blob/main/docs/INSTALLATION.md#upgrading) · [Report an issue](https://github.com/TastingRogue/HomeLedger/issues)
