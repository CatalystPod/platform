# Catalyst Pod website

Interactive prototype of the Catalyst Pod site: three product environments, a live 3D product model, a technology page, and a six-step configurator with a downloadable project brief.

## Run

There is no build step.

```bash
node tools/serve.mjs 4173
```

Open http://localhost:4173. Any static host works too.

## Test

With the server running and Playwright installed:

```bash
node tests/journey.mjs earth ocean space earth-m ocean-m space-m site motion
```

The suite completes the preorder journey for each environment on desktop and phone (`-m`), checks validation, the PDF download and the confirmation page, and visits every route at three widths. Names can be run separately and in parallel.

## Structure

| Path | Purpose |
| --- | --- |
| `js/app.js` | Router, header, menus, footer |
| `js/pages/` | Page content |
| `js/hero.js` | Home page travel between seabed, surface and orbit |
| `js/models.js` | Parametric product models, shared by the site and the renders |
| `js/viewer.js` | 3D viewer: exterior, cutaway, exploded, drawing |
| `js/data.js` | Environments, applications, configurator questions and advice rules |
| `js/configurator.js`, `js/brief.js` | Six-step flow and PDF brief |
| `js/commerce.js` | Quotation, order and payment adapter |
| `css/site.css` | Design tokens and components |
| `tools/render/` | Blender pipeline for the still images |

## Before launch

- **Submissions are simulated.** `js/commerce.js` returns a local reference and sends nothing. Replace its functions with real services. `quote()` can return prices and `payment` can hold a payment provider.
- **No prices, dates or performance figures are published,** because none were supplied. Do not add any without evidence.
- **Every specification carries a claim label** (`CLAIMS` in `js/util.js`): validated, published standard, engineering target, proposed capability or research concept. Nothing is marked validated today.
- Add legal entity details, a contact address, a privacy notice and preorder terms.

## Regenerate the images

Needs Python with `bpy` and `pillow`.

```bash
node tools/render/export.mjs /tmp/geo
```

```bash
cd tools/render && GEO=/tmp/geo OUT=/tmp/png Q=1 python studio.py earth-studio
```

```bash
sh tools/images.sh python /tmp/png assets/img
```

Shots are defined in `heroes.py`, `studio.py` and `scenes.py`. Run one shot per process. `tools/make-letters.mjs` regenerates the lettering geometry.

## Licenses

Archivo is under the SIL Open Font License (`assets/fonts/OFL.txt`). three.js is under the MIT License (`js/vendor/three.LICENSE`).
