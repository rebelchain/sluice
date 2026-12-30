# AI usage and media honesty

This repository was developed with AI coding assistance (Antigravity) under human architectural direction, contract review, and end-to-end verification.

## How AI was used

- **Smart contracts and tests (`contracts/`):** AI assisted in drafting the Soroban Rust implementations for `price-adapter` and `sluice-settlement` along with their 15 unit, negative-control, and seeded invariant tests. Every contract invariant, error path, and the Soroban auth-tree jitter fix (`a280c3b`) was verified against `cargo test --workspace` and live Stellar Testnet execution.
- **Web frontend and API (`apps/web/`):** AI assisted in scaffolding the Next.js App Router pages (`/`, `/app`, `/judge`, `/stats`), Stellar Wallets Kit integration, the server-side `/api/judge/run` relay, and Gate D4 visual QA polish.
- **Verification and documentation (`scripts/`, `docs/`, `README.md`):** AI assisted in authoring verification scripts (`scripts/verify.sh`, `scripts/check-hygiene.mjs`) and technical documentation, grounded strictly in live Testnet deployment manifests (`deployments/testnet.json`) and executed command outputs.

Claude Code was used for the later changes to reserve status and simulation labels, demo mode, small-screen layout, the 62 web tests in `apps/web/tests/`, the added contract tests, and the 33 negative controls in `qa/mutations/` run by `scripts/negative-controls.sh`. The current look of the app and its motion were also built with help from Claude Code. The layout is inspired by the Saro website template for Framer by Viyako Design; none of Saro's code or assets is used.

## Human oversight and custody

- Scope boundaries, threat model decisions, dual-oracle guard parameters (`90,000s` staleness, `150 bps` deviation), and PR review/merge gates were controlled by the human developer.
- Testnet deployment keys and server-side `JUDGE_*` credentials were provisioned and isolated locally in `.env.local` (gitignored) and never committed to git.

## Media honesty

- **Zero generative AI imagery:** No AI-generated images, illustrations, mascots, or synthetic product screenshots are used anywhere in the application or repository.
- **Deterministic UI assets:** All drawings (`HowItWorksScene.tsx` with `scene.ts`, `DutchAuctionCurve.tsx`, `ClosingPanel.tsx`), favicon (`icon.svg`), and status indicators (`lucide-react`) are deterministic SVG and CSS rendered directly from code and live Soroban RPC state.
- **Live vs. simulated labeling:** Whenever Soroban Testnet RPC is unreachable or server-side `JUDGE_*` secrets are absent, the UI explicitly renders a `Simulated / Cached` banner or badge (`Demo Mode — Simulated` in local demo mode) rather than presenting cached seed data as live ledger state.

## Demo Video & Media Honesty Disclosure

- **Demo Video URL:** [https://youtu.be/or0wgBY1tVE](https://youtu.be/or0wgBY1tVE) (`1920x1080 @60fps`, `1m21s` / `81.5s`, rendered programmatically with Remotion in an isolated local sibling workspace). Scenes marked `Illustrative` are animation drawn from code; one `4.5s` moment is a pre-rendered Three.js clip.
- **Audio:** The English voiceover is synthetic, made locally with Kokoro-82M (Apache-2.0, voice `af_heart`). Music and sound effects are synthesized from code, without samples.
- **Screen Captures & Speed Disclosure:** The app footage is one browser recording of [https://sluice-fawn.vercel.app/judge](https://sluice-fawn.vercel.app/judge) on 30 December 2026. Stages `01` through `04` ran once as real Stellar Testnet transactions. Stage `01` is cut from the film; the cut and the playback speeds (`2x` to `16x` during waits) are written on the screen. The mouse pointer is drawn by the recorder. The transaction shown at the end is [`2f1231da...0d3108b`](https://stellar.expert/explorer/testnet/tx/2f1231daa1e67379c7f6c3a77117ffe67ff636adeb21d258cbfd119d40d3108b).
