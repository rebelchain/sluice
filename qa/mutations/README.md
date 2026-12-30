# Negative controls

The patches in this folder are deliberate damage used to test the tests; none of them is applied to the code.

## How it works

`manifest.json` lists each patch with one test command and the failure text that test must print. For each entry, `scripts/negative-controls.sh` applies the patch, runs the test and requires it to fail with that text, reverts the patch, and requires the test to pass again. A test that stays green with the damage in place counts as a failure.

## Run it

From the repository root, with a clean working tree, `python3`, Rust and the web dependencies (`npm --prefix apps/web ci`):

```bash
bash scripts/negative-controls.sh
```

The last line is `NEGATIVE CONTROLS: k/N`. It edits files while it runs, so do not build or test in the same folder at the same time.

## Example: NC-01

`NC-01-stale-chainlink.patch` removes the check that rejects an old Chainlink price in `price-adapter`. The test `test_rejects_stale_oracle` must then fail, because it expects `StalePrice` and no longer gets it.
