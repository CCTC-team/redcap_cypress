# cypress-runner — CI-consistent local test runner

Reproduces the GitHub Actions browser environment **on your Mac**, so failures
that only appear in CI (headless-Linux timing/focus races — e.g. the eConsent
PDF.js survey-options flow) surface locally in a minutes-long loop instead of a
per-CI-run wait.

It runs the Cypress suite inside a Linux container (`cypress/included` +
native Chromium) against the all-in-one REDCap container already running on the host.
The container shares the host network and Docker socket, so the suite's
`baseUrl` and the `docker exec`/`docker cp` tasks in `cypress.config.js` work
unchanged.

> This is a **local development tool only**, not part of the CI path. CI uses the
> image in [`cypress_runner/`](../../cypress_runner/README.md), which has the specs
> and dependencies baked in. This one mounts your working tree instead, so it runs
> the features and steps you are editing without an image rebuild.

## Prerequisites

The all-in-one REDCap container (`CCTC_REDCap_Docker`) must already be up. From the
`redcap_cypress` directory:

```sh
(cd ../redcap_docker_aio && docker compose up -d)
```

Every feature file resets the REDCap database, so a run wipes whatever is in it.

## Usage

Run from the `redcap_cypress` directory:

```sh
# A single spec
./docker_bin/cypress-runner/run.sh --spec \
  "redcap_rsvc/Feature Tests/C/e-Consent framework_24/C.3.24.0105. - eConsent enable.feature"

# Multiple specs (comma-separated, no spaces after commas inside one --spec)
./docker_bin/cypress-runner/run.sh --spec "path/A.feature,path/B.feature"

# The whole suite
./docker_bin/cypress-runner/run.sh
```

Any extra args are passed straight through to `cypress run`.

## CI emulation (`run-ci.sh`)

`run.sh` does a plain `cypress run` over whatever `--spec` you pass. `run-ci.sh`
instead reproduces how the GitHub `cypress-tests-aio.yml` workflow runs the specs:

* **shards** the spec set via `SHARD_INDEX`/`SHARD_TOTAL`, and
* runs each shard through `npm run test:retry-failed` — the same wrapper CI uses
  (up to 3 attempts per failed spec, with the stall watchdog).

CI splits the suite into 8 shards, but this script defaults to 4. Set
`SHARD_TOTAL=8` to get the same specs per shard as CI:

```sh
SHARD_TOTAL=8 ./docker_bin/cypress-runner/run-ci.sh 3    # only CI's shard 3
SHARD_TOTAL=8 ./docker_bin/cypress-runner/run-ci.sh 2 4  # CI's shards 2 and 4
SHARD_TOTAL=8 ./docker_bin/cypress-runner/run-ci.sh      # all 8 shards, sequential
FORCE_NPM_CI=1 ./docker_bin/cypress-runner/run-ci.sh  # fresh dep install
INCLUDE_MODULES=1 ./docker_bin/cypress-runner/run-ci.sh  # include EM specs
```

How it differs from CI:

* Shards run **one after another** against the one local REDCap container. CI runs
  its 8 shards in parallel, each on its own machine with its own REDCap container.
* Specs come from your local `redcap_rsvc/`, not the version pinned in
  `package-lock.json`, so the list can differ from CI's.
* The stall watchdog waits 30 minutes (`CYPRESS_STALL_MS`), against 60 in CI. A spec
  that legitimately takes longer, such as B.4.8.0300 (about 48 minutes in CI), can be
  killed and retried here.
* Spec set is **core-only** (`redcap_rsvc` A–D + `cypress/features`) via
  [`list-core-specs.js`](list-core-specs.js), matching CI's runner image,
  which has no EM modules. Your local `redcap_source/modules` would otherwise add
  ~183 EM specs and shift the slicing. Set `INCLUDE_MODULES=1` to use the real
  `scripts/list-specs.js` instead.

> **`PARALLEL=1` no longer works.** It starts a separate REDCap stack per shard using
> `redcap_docker/shard-stack.sh`, which was removed from CCTC_REDCap_Docker along with
> the old multi-container stack.

## Environment knobs

| Var | Default | Effect |
|-----|---------|--------|
| `RUNNER_BROWSER` | `chromium` | Browser passed to `cypress run --browser` (`run.sh` only). |
| `FORCE_NPM_CI` | `0` | `1` forces a fresh `npm ci` even if deps are already present. |
| `REDCAP_CONTAINER` | `CCTC_REDCap_Docker` | REDCap container to test against. |
| `MYSQL_CONTAINER` | `REDCAP_CONTAINER` | Container running the database, if it's a different one. |
| `SHARD_TOTAL` | `4` | Number of shards (`run-ci.sh` only). CI uses 8. |
| `INCLUDE_MODULES` | `0` | `1` adds the EM specs (`run-ci.sh` only). |

Linux `node_modules` live in the named Docker volume `cctc_cypress_node_modules`
(populated by `npm ci` on first run, reused after) — separate from the host's
macOS `node_modules`. After bumping a pinned dependency (e.g. an `rctf` tag),
re-run with `FORCE_NPM_CI=1` once to pick it up.

## Browser and architecture

CI's runner image also uses Debian's Chromium, but on amd64. This runner builds for
your machine's own architecture (arm64 on Apple Silicon), so it runs without emulation.
The Chromium version can differ, because each image installs the one that is current
when it is built.
