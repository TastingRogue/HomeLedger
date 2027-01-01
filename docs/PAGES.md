# HomeLedger on GitHub Pages

The public site lives at [tastingrogue.github.io/HomeLedger](https://tastingrogue.github.io/HomeLedger/).
Run the following from the repository root with Node 22 and dependencies installed.

```sh
node scripts/check-pages.mjs
python -m http.server 8080 --bind 127.0.0.1 --directory dist/pages
```

Open [the local site](http://127.0.0.1:8080/HomeLedger/). The build writes to the ignored
`dist/pages/HomeLedger/` directory. The Pages workflow builds on changes to the site
sources on main and uploads only the public output. CI runs the same checks for pull requests.

## Editing

- Keep the English landing page, installation commands, screenshots and video in `docs/`.
  The generator reads the English HTML shell, then fills the navigation and metadata.
- Edit `scripts/pages/locales.mjs` for navigation, captions and localized introductions.
  Add guides to `content.mjs` and comparisons to `comparisons.mjs`. Include every
  supported language, the screenshot name and a manual chapter or file. Link comparison claims
  to the other project's documentation. The manual is available in English and Spanish.
  The currency guide and home page FAQ share the question and answer in `currencies.mjs`.
  Translate the AI and comparison questions in `questions.mjs`. Their answers link to the existing guides.
- Keep the original JPEG for full-size viewing. The build derives smaller WebP files.
  When replacing the tour, update the duration and upload date in `build.mjs`.
- The generator writes the sitemap, canonical links and language alternates. Check
  the deployed URLs after publication, especially after changing paths.

## Search and assistant discovery

Each stable release rebuilds Pages from main, including Windows-only releases. The version
and release link come from the root package. The app translations supply the settings
labels and the backend supplies the currency codes. A shared SoftwareApplication ID
connects the guides, repository and Docker Hub listing. New features still need
reviewed explanations and translations when added.

The experimental [llms.txt](https://tastingrogue.github.io/HomeLedger/llms.txt) links to
public guides, comparisons and translated documentation. It is generated alongside
the sitemap. It does not control crawling or guarantee inclusion in search results.

## Google Search Console

1. In [Search Console](https://search.google.com/search-console/), use the URL prefix
   property `https://tastingrogue.github.io/HomeLedger/` including capitalization.
2. If verification is needed, choose HTML tag. Copy only its content value into
   the repository's Actions **variable** `GOOGLE_SITE_VERIFICATION`. This is a public
   verification value. Never use a Google password or OAuth token.
3. Run **Deploy GitHub Pages** on main, confirm the tag on the live home page and
   click Verify. Leave the variable in place for subsequent ownership checks.
4. Submit [sitemap.xml](https://tastingrogue.github.io/HomeLedger/sitemap.xml).
   Inspect each language home page and check indexing, impressions and queries over time.

Google reads [robots.txt at the host root](https://developers.google.com/crawling/docs/robots-txt/robots-txt-spec).
This project can only deploy under /HomeLedger/. A missing root file (404) allows
crawling. If the account later hosts a root site, add this sitemap URL there and check
that its rules allow /HomeLedger/. No tracking script or live finance instance is required.
