# Lipford Dutch Website

Public home page and design system for `lipfordutch.com`, built as zero-build modern HTML, CSS, and vanilla JavaScript.

## Structure

- `index.html`: Home page giving equal hero billing to Will Lipford's infrastructure/civic work and Keith Bloemendaal's self-hosted app suite, plus founder bios.
- `apps/index.html`: Interactive 6-app tabbed workbench and directory linking to each app landing page and docs.
- `infrastructure/index.html`: Will Lipford's observability path diagram, network/civic/guide projects, and Carolina Beach builds.
- `techat/`, `datum/`, `cairn/`, `onq/`, `rapport/`, `penciled/`: Individual app landing pages (`/<app>/`) with `/<app>/docs/` mounted read-only from each app's MkDocs volume on `ubuntu` (light mode default via Nginx `sub_filter`).
- `internal/design-system/`: Internal-only token reference kept in Git, excluded from public deployment.
- `css/tokens.css`: Reactive `light-dark()` color tokens, strict 2-font / 3-size body scale, spacing, motion, and Forced Colors Mode overrides.
- `css/site.css`: Layout, responsive popover navbar, accessible tablist workbench, scroll-driven effects, and print/a11y rules.
- `js/site.js`: Progressive enhancement for navbar layout measurement, color-scheme overrides, accessible tabs, and feature-detected fallbacks.
- `assets/brand/`: Geometric LD monogram SVGs and favicon.
- `assets/screens/`: Optimized WebP screenshots captured from the six app repositories.
- `deploy/compose.yml`, `deploy/nginx.conf`, `scripts/deploy.sh`: Docker + `cloudflared` deployment to `ubuntu:/srv/lipfordutch` (`lipfordutch-hpu` tunnel).

## Deploy

```sh
./scripts/deploy.sh
```

Syncs the static site and Nginx/Compose config to `ubuntu:/srv/lipfordutch` over Tailscale SSH. Tunnel credentials live only in `/srv/lipfordutch/.env` on `ubuntu`.

## Local Preview

```sh
python3 -m http.server 8080
```

Then visit `http://127.0.0.1:8080/` and `http://127.0.0.1:8080/design-system/`.

## Constraints

- Zero build step and zero runtime dependencies (deploys directly to Cloudflare Pages or GitHub Pages).
- Follow `gemini-frontend-design` and Google Modern Web Guidance when modifying markup or styles.
- Keep `AGENTS.md` short and up to date; `CLAUDE.md` only imports `@AGENTS.md`.
