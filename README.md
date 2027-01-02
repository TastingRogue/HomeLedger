<div align="center">

<img src="docs/homeledger.png" width="72" alt="" />

# HomeLedger

**Your finances. Your data. Your control.**

HomeLedger is a free, open-source personal finance manager for tracking spending
and planning budgets across currencies. Self-host it with Docker or Home Assistant,
or try the Windows desktop preview.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Latest release](https://img.shields.io/github/v/release/TastingRogue/HomeLedger?label=version&color=22c55e)](https://github.com/TastingRogue/HomeLedger/releases/latest)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](https://hub.docker.com/r/irving1flores/homeledger)

[**Watch the 22-second tour**](https://tastingrogue.github.io/HomeLedger/#tour) · [Install](#quick-start) · [Guides](https://tastingrogue.github.io/HomeLedger/docs/) · [User manual](docs/USER_MANUAL.md)

</div>

### ❤️ Help keep HomeLedger free and open source

<div align="center">

[![Sponsor on GitHub](https://img.shields.io/badge/Sponsor_on_GitHub-%E2%99%A5-ea4aaa?style=for-the-badge&logo=githubsponsors&logoColor=white)](https://github.com/sponsors/TastingRogue)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/TastingRogue)
[![Star the project](https://img.shields.io/badge/Star_the_project-181717?style=for-the-badge&logo=github&logoColor=white)](https://github.com/TastingRogue/HomeLedger)

</div>

Prefer Docker? [Star the image on Docker Hub](https://hub.docker.com/r/irving1flores/homeledger).

<a href="docs/screenshots/dashboard.jpg"><img src="docs/screenshots/dashboard.jpg" alt="HomeLedger Normal dashboard showing account balances, cash flow and spending categories with demo data" width="100%" /></a>

## Quick start

Choose how you want to use HomeLedger:

| Where | Get started | Status |
| --- | --- | --- |
| **Your server, NAS or homelab** | [Install with Docker](docs/INSTALLATION.md#docker-recommended-for-production) | Recommended for production |
| **Your Windows PC** | [Download the Windows x64 installer](https://github.com/TastingRogue/HomeLedger/releases/latest) | Unsigned preview; use synthetic data for testing |
| **Home Assistant** | [Install the add-on or connect an existing instance](docs/HOME_ASSISTANT.md) | Add-on + HACS integration |

The desktop preview needs no separate server or Docker. See its
[guide and limitations](docs/desktop.md); macOS/Linux installer validation is pending.

### 💛 Sponsors & supporters

A special thank you to [@regisloumont](https://github.com/regisloumont),
**HomeLedger's first sponsor!** Your support and thoughtful bug reports helped
improve recurring payments, time zones, and multi-currency balances in v1.3.0.
Thank you for helping make HomeLedger better for everyone.

## Features

- **See your finances together.** Track bank accounts, credit cards, cash, investments and net worth.
- **Keep spending organized.** Record income and expenses, transfer money between accounts, import bank files or [CSV transactions from Actual Budget and Firefly III](docs/USER_MANUAL.md#moving-from-actual-budget-or-firefly-iii), and categorize transactions with rules.
- **Plan ahead.** Set budgets and savings goals, manage loans, and track subscriptions and upcoming payments.
- **Understand your money.** Explore cash flow, spending categories and trends through reports and alerts.
- **Keep the paperwork.** Attach receipts and invoices, extract their details, and export or back up your data.
- **Connect your tools.** Use Home Assistant, the REST API, or the optional MCP integration for AI assistants.

[Track income and expenses in different currencies](https://tastingrogue.github.io/HomeLedger/multi-currency/) with manual rates or optional daily quotes.
MCP is off by default and requires user confirmation before enabling.

[Explore the user manual](docs/USER_MANUAL.md) · [Full feature and technical reference](docs/REFERENCE.md)

## Interface themes

**Normal**, shown above, offers light and dark modes. **Cyberpunk 2077**, shown
below, uses a burgundy background, electric yellow headers and cyan accents.
Both themes use the same data and financial workflows, with responsive layouts.

<a href="docs/screenshots/dashboard-cyberpunk.jpg"><img src="docs/screenshots/dashboard-cyberpunk.jpg" alt="HomeLedger Cyberpunk dashboard with demo accounts, charts and financial summaries" width="100%" /></a>

Switch in **Settings → Profile → Interface design**. Your choice is saved in your
browser, and your Normal light/dark preference is preserved when switching themes.

[View the screenshot gallery](docs/SCREENSHOTS.md) · [Create a theme](docs/THEMES.md)

Screenshots use synthetic demo data. The Cyberpunk theme is an unofficial visual
inspiration; HomeLedger is not affiliated with CD PROJEKT RED.

## Supported languages and translation credits

Choose your language in **Settings → Profile**.

| Language | Locale | Credit |
| --- | --- | --- |
| English | `en` | Original project language |
| Spanish (Español) | `es` | Original project language |
| Brazilian Portuguese (Português do Brasil) | `pt-BR` | [Thiago Alves (@ThiaAlves)](https://github.com/ThiaAlves), [PR #20](https://github.com/TastingRogue/HomeLedger/pull/20) |
| German (Deutsch) | `de` | [@matz1514](https://github.com/matz1514) |
| French (Français) | `fr` | HomeLedger · [regisloumont](https://github.com/regisloumont) · [Dashboard](https://github.com/TastingRogue/HomeLedger/discussions/65) and [subscription wording](https://github.com/TastingRogue/HomeLedger/discussions/66) |
| Italian (Italiano) | `it` | HomeLedger · native review welcome |
| Dutch (Nederlands) | `nl` | HomeLedger · native review welcome |
| Polish (Polski) | `pl` | HomeLedger · native review welcome |
| Japanese (日本語) | `ja` | HomeLedger · native review welcome |
| Simplified Chinese (简体中文) | `zh-CN` | HomeLedger · native review welcome |
| Korean (한국어) | `ko` | HomeLedger · native review welcome |
| Russian (Русский) | `ru` | HomeLedger · native review welcome |
| Turkish (Türkçe) | `tr` | HomeLedger · native review welcome |

Spotted an awkward translation? Suggest a correction in [Translations & Localization](https://github.com/TastingRogue/HomeLedger/discussions/categories/translations-localization) in your own language. No coding required.

Languages are modular packs shared across web, backend and desktop.
[Contribute a translation](CONTRIBUTING.md#adding-a-language).

## Help and documentation

[English](https://tastingrogue.github.io/HomeLedger/) · [Español](https://tastingrogue.github.io/HomeLedger/es/) · [Português (Brasil)](https://tastingrogue.github.io/HomeLedger/pt-br/)

| I want to… | Go to |
| --- | --- |
| Install or configure HomeLedger | [Installation](docs/INSTALLATION.md) · [Environment variables](docs/INSTALLATION.md#environment-variables) |
| Learn the app | [User manual](docs/USER_MANUAL.md) · [Manual en español](docs/USER_MANUAL.es.md) |
| Upgrade or recover access | [Upgrading](docs/INSTALLATION.md#upgrading) · [Account recovery](docs/INSTALLATION.md#account-recovery-locked-out) |
| Configure HTTPS or backups | [Deployment and operations](docs/DEPLOYMENT.md) |
| Connect Home Assistant | [Add-on and integration guide](docs/HOME_ASSISTANT.md) |
| Build an integration | [API reference](docs/REFERENCE.md#api-endpoints) · [MCP guide](docs/USER_MANUAL.md#mcp-ai-assistants) |
| Report a problem or suggest a feature | [Open an issue](https://github.com/TastingRogue/HomeLedger/issues/new/choose) |

## Contribute

Bug reports, translations, documentation and code contributions are welcome.
Start with the [contributing guide](CONTRIBUTING.md), explore the
[roadmap](ROADMAP.md), or read the [changelog](CHANGELOG.md).

HomeLedger is built with SvelteKit, Fastify, TypeScript and SQLite.
[Development setup](CONTRIBUTING.md#setup) · [Theme contributions](docs/THEMES.md) · [How releases work](docs/RELEASING.md)

Please follow our [Code of Conduct](.github/CODE_OF_CONDUCT.md).
Report vulnerabilities through the [Security Policy](.github/SECURITY.md).

## Support HomeLedger

HomeLedger is built and maintained in spare time and will remain free.
[Sponsoring](https://github.com/sponsors/TastingRogue) or
[buying a coffee](https://buymeacoffee.com/TastingRogue) helps keep the project going.
Starring the repository, reporting bugs and helping other users also make a difference.

## License

[MIT](LICENSE)
