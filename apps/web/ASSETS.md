# Asset inventory and attribution

All visual brand marks, token icons, and protocol logos bundled under `apps/web/public/`, and the fonts under `apps/web/src/app/fonts/`, are listed below with their source URLs and usage scope. Zero generative AI images or illustrations are included in this repository.

## Brand assets (`public/brand/`)

| Path | Format | Source | License / Terms |
| :--- | :--- | :--- | :--- |
| `public/brand/sluice-mark.svg` | SVG (`32x32`) | Original deterministic geometric SVG created for Sluice (matches `src/app/icon.svg`) | MIT (same as repository) |

## Token icons (`public/tokens/`)

| Path | Asset | Format | Source URL | Terms |
| :--- | :--- | :--- | :--- | :--- |
| `public/tokens/usdc.svg` | Circle `USDC` | SVG (`1:1`) | Official USDC brand mark (`usd-coin-usdc-seeklogo.svg`, cropped to `1:1` coin bounds) | Circle brand guidelines (informational settlement asset identification) |
| `public/tokens/usdy.png` | Ondo `USDY` (`mockUSDY` on Testnet) | PNG (`128x128`) | `https://coin-images.coingecko.com/coins/images/31700/large/usdy_%281%29.png` | Ondo Finance token mark (informational RWA identification) |
| `public/tokens/ustry.png` | Etherfuse `USTRY` | PNG (`128x128`) | `https://static.etherfuse.com/stablebond/spl-ustry.png` | Etherfuse Stablebond asset mark (informational RWA identification) |
| `public/tokens/cetes.png` | Etherfuse `CETES` | PNG (`128x128`) | `https://static.etherfuse.com/stablebond/spl-cetes.png` | Etherfuse Stablebond asset mark (informational RWA identification) |
| `public/tokens/dejaaa.png` | Centrifuge `deJAAA` | PNG (`128x128`) | `https://coin-images.coingecko.com/coins/images/102172528/large/deJAAA.png` | Centrifuge Janus Henderson AAA CLO mark (informational RWA identification) |

## Protocol & oracle logos (`public/protocols/`)

| Path | Protocol | Format | Source URL | Terms |
| :--- | :--- | :--- | :--- | :--- |
| `public/protocols/stellar.svg` | Stellar Network / Soroban | SVG (`24x24`) | Official Stellar mark (`stellar.svg`) | Stellar Development Foundation brand guidelines |
| `public/protocols/chainlink.svg` | Chainlink Data Feeds | SVG (`1:1` hexagon mark) | Official Chainlink hexagon mark extracted from `Chainlink-Logo-Blue.svg` | Chainlink brand guidelines |
| `public/protocols/reflector.png` | Reflector SEP-40 Oracle | PNG (`128x128`) | `https://avatars.githubusercontent.com/u/133155245?v=4` | Reflector Oracle organization mark |
| `public/protocols/aquarius.png` | Aquarius Stellar AMM | PNG (`128x128`) | `https://aqua.network/assets/img/aqua-logo.png` | Aquarius Network brand mark (benchmark comparison reference) |

## Video poster (`public/video/`)

| Path | Format | Source | License / Terms |
| :--- | :--- | :--- | :--- |
| `public/video/demo-poster.webp` | WebP (`16:9`) | One frame of the Sluice demo film, drawn from code with Remotion and Three.js | MIT (same as repository) |

## Fonts (`src/app/fonts/`)

Latin subsets of the variable fonts, as served by Google Fonts. Each license text is next to its font.

| Path | Font | Format | Source | License |
| :--- | :--- | :--- | :--- | :--- |
| `src/app/fonts/inter-tight-latin.woff2` | Inter Tight | WOFF2, variable, latin | [Google Fonts](https://fonts.google.com/specimen/Inter+Tight) | SIL OFL 1.1 (`OFL-intertight.txt`) |
| `src/app/fonts/jetbrains-mono-latin.woff2` | JetBrains Mono | WOFF2, variable, latin | [Google Fonts](https://fonts.google.com/specimen/JetBrains+Mono) | SIL OFL 1.1 (`OFL-jetbrainsmono.txt`) |

## Layout reference

The layout of the landing page, the navbar and `/judge` is inspired by the Saro website template for Framer by Viyako Design. None of its code, photos, logos or icons is used: the components are written for this repository and the images are the ones listed above.
