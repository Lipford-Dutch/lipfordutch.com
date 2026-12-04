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

Deploy the repository root directly to Cloudflare Pages or GitHub Pages with no build command and output directory `.`.
