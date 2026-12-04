# lipfordutch.com

Home page and living design system for **Lipford Dutch** ([github.com/Lipford-Dutch](https://github.com/Lipford-Dutch)), built by Will Lipford and Keith Bloemendaal.

## What lives here

- **Home page** (`index.html`): interactive preview of the six self-hosted apps (techat, datum, cairn, OnQ, rapport, penciled), Will Lipford's network automation, observability, civic, and Carolina Beach builds, and founder profiles.
- **Design system** (`design-system/index.html`): live tokens, typography specimens, brand marks, interactive controls, and platform standards.

## Local preview

No build step or package install is required. Serve the repository root over HTTP:

```sh
python3 -m http.server 8080
```

Open `http://127.0.0.1:8080/` and `http://127.0.0.1:8080/design-system/`.

## Deployment

Served from `ubuntu:/srv/lipfordutch` behind the `lipfordutch-hpu` Cloudflare Tunnel (`nginx:1.29-alpine` + `cloudflare/cloudflared:2026.11.2`). Push updates over Tailscale SSH with:

```sh
./scripts/deploy.sh
```
