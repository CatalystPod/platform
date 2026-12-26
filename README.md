# Catalyst Pod website

Interactive prototype of the Catalyst Pod site: three product environments, a live 3D product model, a technology page, and a six-step configurator with a downloadable project brief.

## Run

The site runs straight from the source files.

```bash
node tools/serve.mjs 4173
```

Open http://localhost:4173.

## Deploy on Cloudflare Pages

`npm run build` copies the website, and nothing else, to `dist`. Any static host can serve that folder.

Connect this repository once:

1. In the Cloudflare dashboard, open **Workers & Pages** and select **Create application**.
2. Follow the link at the bottom of the page to Cloudflare Pages, then select **Import an existing Git repository** and choose this repository.
3. Enter these settings and select **Save and Deploy**.

| Setting | Value |
| --- | --- |
| Project name | `catalystpod` |
| Production branch | The branch that should be live |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |

After that, every push to the production branch goes live, and every other branch gets its own preview address. Add your domain in the project, under **Custom domains**.

To preview the result on Cloudflare's runtime:

```bash
npm run build && npx wrangler pages dev dist
```

## Test

With the server running and Playwright installed:

```bash
node tests/journey.mjs earth ocean space earth-m ocean-m space-m site review motion
```

The suite completes the preorder journey for each environment on desktop and phone (`-m`), checks validation, the PDF download and the confirmation page, and visits every route at three widths. `review` keeps earlier review findings from coming back: starting points by industry, the header button on product pages, the menu and long project briefs. Names can be run separately and in parallel.

## Structure

| Path | Purpose |
| --- | --- |
| `js/app.js` | Router, header, menus, footer |
| `404.html` | Page shown for unknown addresses |
| `js/pages/` | Page content |
| `js/hero.js` | Home page travel between seabed, surface and orbit |
| `js/models.js` | Parametric product models, shared by the site and the renders |
| `js/viewer.js` | 3D viewer: exterior, cutaway, exploded, drawing |
| `js/data.js` | Environments, applications, configurator questions and advice rules |
| `js/configurator.js`, `js/brief.js` | Six-step flow and PDF brief |
| `js/commerce.js` | Quotation, order and payment adapter |
| `css/site.css` | Design tokens and components |
| `css/ux-pages.css`, `css/ux-flow.css` | Page, navigation and configurator refinements |
| `tools/build.mjs` | Copies the website to `dist` for hosting |
| `tools/render/` | Blender pipeline for the still images |

## Before launch

- **Submissions are simulated.** `js/commerce.js` returns a local reference and sends nothing. Replace its functions with real services. `quote()` can return prices and `payment` can hold a payment provider.
- **No prices, dates or performance figures are published,** because none were supplied. Do not add any without evidence.
- **Every specification carries a claim label** (`CLAIMS` in `js/util.js`): validated, published standard, engineering target, proposed capability or research concept. Nothing is marked validated today.
- Add legal entity details, a contact address, a privacy notice and preorder terms.

## Regenerate the images

Needs Python with `bpy`, `numpy`, `scipy`, `h5py` and `pillow`. Export the product geometry first:

```bash
node tools/render/export.mjs /tmp/geo
```

Download the satellite picture and the elevation data once. This takes about 1.5 GB in `tools/render/data`, which git ignores:

```bash
cd tools/render && python orbit.py prepare data && python nature.py prepare data
```

Render a shot. `Q` sets size and sample count: below 0.2 for a small preview, 0.6 for the finished images.

```bash
cd tools/render && GEO=/tmp/geo OUT=/tmp/png Q=0.6 python heroes.py earth
```

`CROP="x0,y0,x1,y1"` (fractions of the frame) renders one patch at full size. Convert the finished PNG files:

```bash
sh tools/images.sh python /tmp/png assets/img
```

Shots are defined in `heroes.py`, `studio.py` and `scenes.py`. Run one shot per process. `lib.py` holds the product finishes, `nature.py` the landscapes and `orbit.py` the view of Earth. `tools/make-letters.mjs` regenerates the lettering geometry.

## Image sources

The products and scenes are original renderings. Two backgrounds use public data:

- **Earth from orbit and from the Moon:** NOAA GOES-16 full-disk imagery, 16 March 2023, 14:30 UTC, from [NOAA open data on AWS](https://registry.opendata.aws/noaa-goes/). Reprojected, recolored and combined with a computed atmosphere.
- **Mountains:** elevation around Port Valdez, Alaska, from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). 3DEP (formerly NED) and GMTED2010 terrain data courtesy of the U.S. Geological Survey. ETOPO1 terrain data from the U.S. National Oceanic and Atmospheric Administration. ArcticDEM terrain data created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691 and 1542736.

## Licenses

Archivo is under the SIL Open Font License (`assets/fonts/OFL.txt`). three.js is under the MIT License (`js/vendor/three.LICENSE`).
