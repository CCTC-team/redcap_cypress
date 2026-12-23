# CCTC REDCap Cypress Test Suite

[![REDCap Cypress Tests (AIO)](https://github.com/CCTC-team/redcap_cypress/actions/workflows/cypress-tests-aio.yml/badge.svg?branch=redcap_val)](https://github.com/CCTC-team/redcap_cypress/actions/workflows/cypress-tests-aio.yml)

This repository is a fork of [Vanderbilt's REDCap Cypress repo](https://github.com/vanderbilt-redcap/redcap_cypress) modified to use [CCTC_REDCap_Docker](https://github.com/CCTC-team/CCTC_REDCap_Docker), which mirrors CCTC production settings.

It provides automated Cypress tests for REDCap using BDD-style Gherkin feature files, with both Vanderbilt's official RSVC tests and CCTC's additional validated tests.

---

## Who are we

The Cambridge Cancer Trials Centre (CCTC) is a collaboration between Cambridge University Hospitals NHS Foundation Trust, the University of Cambridge, and Cancer Research UK. Founded in 2007, CCTC designs and conducts clinical trials and studies to improve outcomes for patients with cancer or those at risk of developing it. In 2011, CCTC began hosting the Cambridge Clinical Trials Unit - Cancer Theme (CCTU-CT).

CCTC has two divisions: Cancer Theme, which coordinates trial delivery, and Clinical Operations.

## Prerequisites

- [CCTC REDCap Docker](https://github.com/CCTC-team/CCTC_REDCap_Docker) environment running (see its README for setup)
- Node.js and npm installed
- Cypress `^15.10.0` installed globally or as a peer dependency

## Setup

1. Clone this repo inside the `CCTC_REDCap_Docker` folder:
   ```
   cd CCTC_REDCap_Docker
   git clone git@github.com:CCTC-team/redcap_cypress.git
   ```

2. Copy example configuration files:
   ```
   cd redcap_cypress
   cp cypress.config.js.example cypress.config.js
   cp cypress.env.json.example cypress.env.json
   ```

3. Install dependencies:
   ```
   npm install
   ```

4. Install RSVC feature tests:
   ```
   npm run redcap_rsvc:install
   ```
   This moves `node_modules/redcap_rsvc/` to `redcap_rsvc/` and copies fixture files into `cypress/fixtures/`.

---

## WARNING

**Do NOT configure `cypress.config.js` or `cypress.env.json` with production environment values.**

**If you set the `mysql` section of `cypress.env.json` to your production database, YOU WILL ERASE YOUR PRODUCTION DATABASE.**

The framework resets the database to a clean installation before each feature test (see [Database Strategy](#database-strategy)). Always use a dedicated test environment.

---

## Configuration

### cypress.config.js

Copy `cypress.config.js.example` and update the following URLs to match your environment:

| Setting | Default | Description |
|---------|---------|-------------|
| `baseUrl` | `https://localhost:8443` | The base URL of your REDCap instance. Update the host and port if your Docker setup differs. |
| `mailHogUrl` | `http://localhost:8025` | The URL of the MailHog web UI. Update the host and port if your Docker setup differs. |

These values are referenced throughout the test suite via `Cypress.config('baseUrl')` and `Cypress.config('mailHogUrl')`.

### cypress.env.json

Copy `cypress.env.json.example` and update values for your environment:

```json
{
  "users": {
    "standard": {
      "user": "test_user",
      "pass": "Testing123"
    },
    "admin": {
      "user": "test_admin",
      "pass": "Testing123"
    },
    "Test_Admin": {
      "user": "Test_Admin",
      "pass": "Testing123"
    },
    "Test_User1": {
      "user": "Test_User1",
      "pass": "Testing123"
    },
    "Test_User2": {
      "user": "Test_User2",
      "pass": "Testing123"
    },
    "Test_User3": {
      "user": "Test_User3",
      "pass": "Testing123"
    },
    "Test_User4": {
      "user": "Test_User4",
      "pass": "Testing123"
    }
  },
  "redcap_version": "17.5.9",
  "language": "English",
  "redcap_hooks_path": "/var/www/html/hook_functions.php",
  "temp_folder": "/var/www/html/temp",
  "file_repository": "/var/www/html/redcap_file_repository",
  "mysql": {
    "host": "127.0.0.1",
    "path": "docker_bin/mysql",
    "port": "3400",
    "db_name": "redcap",
    "db_user": "root",
    "db_pass": "root",
    "docker_container": "CCTC_REDCap_Docker"
  },
  "timezone_override": "Europe/London",
  "bootstrap_settings": {
    "core": true,
    "hooks": false,
    "modules": false,
    "plugins": false,
    "projects" : false
  },
  "redcap_plus_subscription_key": "",
  "skip_redcap_plus_tests": true
}
```

### Configuration Reference

| Variable | Description |
|----------|-------------|
| `redcap_version` | REDCap version to test against. Must match a version available in `../redcap_source/`. |
| `language` | Language setting for REDCap. |
| `redcap_hooks_path` | Path to the hook functions file inside the Docker container. |
| `temp_folder` | Path to the REDCap temp folder. |
| `file_repository` | Path to the REDCap file repository. |
| `timezone_override` | Timezone override for tests (e.g., `Europe/London`). |
| `redcap_plus_subscription_key` | REDCap+ subscription key for upstream REDCap+ steps. Empty for CCTC. |
| `skip_redcap_plus_tests` | `true` skips upstream steps that need a REDCap+ subscription. CCTC has none, so keep it `true`. |

### mysql

| Key | Description |
|-----|-------------|
| `host` | MySQL hostname or IP. Use `127.0.0.1` for local Docker access. |
| `path` | Path to the mysql binary wrapper (e.g., `docker_bin/mysql`). |
| `port` | MySQL port exposed by Docker (default: `3400`). |
| `db_name` | Database name (default: `redcap`). |
| `db_user` | Database user (default: `root`). |
| `db_pass` | Database password (default: `root`). |
| `docker_container` | Name of the Docker container running MariaDB (default: `CCTC_REDCap_Docker`, the AIO container). |

### bootstrap_settings

Controls what gets bootstrapped before tests run:

| Key | Description |
|-----|-------------|
| `core` | Bootstrap core REDCap tables and data. |
| `hooks` | Bootstrap hook functions. |
| `modules` | Bootstrap external modules. |
| `plugins` | Bootstrap plugins. |
| `projects` | Bootstrap sample projects. |

---

## Database Strategy

The framework resets the database to a known state before each feature test for deterministic results.

Before the test suite runs, the appropriate tables for your specified REDCap version are installed into the MySQL database. The framework needs:

- `../redcap_source/` containing the version-specific REDCap files
- `redcap_version` set in `cypress.env.json` matching an available version

The seed data includes both an **admin user** and a **standard user**. Which user you log in as depends on the feature being tested.

---

## Upstream Sync

`redcap_val` tracks Vanderbilt's upstream repos through periodic merges. Each sync lands as one merge commit, so `git log --first-parent redcap_val` shows it as a single step.

| Repo | Last synced upstream commit | CCTC tag |
|------|-----------------------------|----------|
| `rctf` (`main`) | `11c34bc` (2026-10-26) | `cctc_v1.0.20` |
| `redcap_rsvc` (`staging`) | `8b96d344` (2026-11-04) | `cctc_v1.0.24` |
| `redcap_cypress` (`master`) | `346e3460` (2026-10-16) | `cctc_v1.1.1` |

The 2026-10-16 sync also moved the suite to **REDCap 17.5.6**. The tags above include the follow-up fixes for 17.x. `.circleci/` was kept deleted (CCTC runs CI on GitHub Actions).

The 2026-10-29 sync of `rctf` and `redcap_rsvc` brought upstream's fixes for **REDCap 17.5.7** and the new Data Resolution Workflow features C.4.18.1500 and C.4.18.1900–2400. `redcap_cypress` was not synced that time: upstream `master` only had pin bumps, a `.circleci` tweak and lockfile updates.

`rctf` `cctc_v1.0.17` and `redcap_rsvc` `cctc_v1.0.19` (2026-10-30) add CCTC fixes for **REDCap 17.5.7/17.5.8**. They also move the field icon steps in D.106, D.113 and D.117 to Vanderbilt's `I ... icon labeled "X" in the row labeled "Y"` step, with DRW query status checked in the popup. The CCTC `{fieldIcons}` steps were removed from `noncore.js`.

`redcap_rsvc` `cctc_v1.0.20` (2026-11-02) trims D.106 to what Vanderbilt's C.4.18.1500–2400 DRW features don't cover. D.106.0100 keeps only verify/de-verify rights per privilege level. D.106.0200 drops the email check and the status/field/user filters and export, and keeps Messenger, attachment download, send back, reopen and the event/DAG filters.

`rctf` `cctc_v1.0.18` (2026-11-20) closes the required-fields dialog before clicking a survey option, and uploads into the hidden file input of the Online Designer CSV import dialogs (D.15.1500 Survey Settings). `cctc_v1.0.19` (2026-12-09) applies that upload path only when one of those dialogs (Survey Settings, Survey Queue, ASIs, Form Display Logic) is open. This was raised in review of vanderbilt-redcap/rctf#142.

`redcap_rsvc` `cctc_v1.0.21` (2026-11-06) syncs Vanderbilt `staging` to `8b96d344`. It adds B.5.21.0800 (Export All Records as PDF) and keeps A.6.4.0600 at 25 logging rows rather than upstream's 35, because 25 passes on REDCap 17.5.9.

`redcap_rsvc` `cctc_v1.0.22` (2026-12-22) changes D.102.0100 to click alert buttons with rctf's `I click on the button labeled "X" in the row labeled "Alert #N"` step, so the CCTC `... for alert "N"` step is removed from `noncore.js`. `cctc_v1.0.21` stays on `19ea6cc` because the REDCap 17.5.9 release pins it.

`rctf` `cctc_v1.0.20` and `redcap_rsvc` `cctc_v1.0.23` (2026-12-22) move D.106.0100, 0200 and 0600 to rctf's `I select the User Right named "Data Resolution Workflow" and choose "<option>"` step: `cctc_v1.0.20` adds the `Data Resolution Workflow` mapping it needs (also offered upstream, vanderbilt-redcap/rctf#144). The CCTC `... named Data Resolution Workflow and choose ...` step and its `drwRights` type are removed from `noncore.js`.

`redcap_rsvc` `cctc_v1.0.24` (2026-12-23) switches those D.106 steps to rctf's generic `I click on the radio labeled "<option>" in the row labeled "Data Resolution Workflow"` step, as Vanderbilt asked on vanderbilt-redcap/rctf#144 (closed). The `Data Resolution Workflow` mapping in rctf `cctc_v1.0.20` is no longer used by any feature.

### Table matching in the synced rctf

The synced rctf compares tables more strictly than older CCTC versions. Features written for the old word-by-word matching may need updating:

- Each column is matched as one whole string, so use REDCap's exact text, including hyphens, case, quotes and commas.
- Logging rows are checked in page order (newest first).
- A blank first cell means "continuation of the previous row". A blank first header cell is rejected.
- Header columns must be in page order. You can leave columns out, but not reorder them.
- For a data-only row, use `I should see a table rows containing the following values in a table:`, not the header-and-rows step.
- REDCap 17 shows lowercase usernames in some places, e.g. the Data Resolution Workflow and Resolve Issues pages.

---

## RSVC Feature Tests

Validated feature tests for REDCap LTS are maintained by the Regulatory & Software Validation Committee:
- **Official (Vanderbilt):** https://github.com/vanderbilt-redcap/redcap_rsvc
- **CCTC extended tests:** https://github.com/CCTC-team/redcap_rsvc

CCTC has automated and validated additional feature tests beyond the official set. Additional step definitions supporting these tests are in:
- `cypress/support/step_definitions/noncore.js`
- `cypress/support/step_definitions/external_module.js`: only the two To-Do List steps that every EM shares

Each External Module keeps its own step definitions in its repo, under `automated_tests/step_definitions/`. The `../[filepart]/step_definitions/**` pattern in `package.json` loads them only for that module's features.

Check the [CCTC Releases Page](https://github.com/CCTC-team/redcap_rsvc/releases) to see available REDCap versions. Older versions are in the [retired repo](https://github.com/CCTC-team/redcap_rsvc_retired/releases).

When installing a specific version, ensure the release tag exists:
```json
"redcap_rsvc": "github:CCTC-team/redcap_rsvc.git#<commit-or-tag>"
```

---

## Running Tests

Both paths run against a running **all-in-one (AIO)** REDCap container ([`../redcap_docker_aio/`](../redcap_docker_aio/)) — start it first, either way:

```bash
cd ../redcap_docker_aio && docker compose up -d
```

Then pick how to run the suite:

| | **Local Cypress** (host binary) | **AIO runner image** (`cypress-runner-aio`) |
|---|---|---|
| Working dir | `redcap_cypress/` | `redcap_cypress/cypress_runner/` |
| Whole suite | `npm run test:local` | `docker compose run --rm cypress` |
| One spec | `npm run test:local -- --spec "redcap_rsvc/Feature Tests/.../X.feature"` | `docker compose run --rm cypress --spec "redcap_rsvc/Feature Tests/.../X.feature"` |
| Interactive GUI | `npm run open:local` | ❌ not supported (headless image — see below) |
| First-time setup | Cypress already in `node_modules` + host cache | Build once (`docker compose build --ssh default`, needs SSH agent) **or** pull the prebuilt image |

### Local Cypress (host binary)

Run against the AIO container with the `:local` npm scripts:

```bash
# from redcap_cypress/
npm run test:local                       # whole suite (headless)

npm run test:local -- --spec \
  "redcap_rsvc/Feature Tests/C/Randomization_30/C.3.30.0200. - Randomization project enable.feature"

npm run open:local                       # interactive GUI Test Runner
```

These call [`scripts/run-local.sh`](scripts/run-local.sh), whose **essential** job is to **unset `ELECTRON_RUN_AS_NODE`** before launching Cypress. VSCode / Claude Code (both Electron apps) export that var into their integrated terminals, which makes Cypress's own Electron binary boot as plain Node and reject its GUI flags (`bad option: --no-sandbox`). It can only be fixed in the shell **before** Cypress starts — *not* in `cypress.config.js`, because Electron reads it at process launch, before any config runs. (The wrapper also fails fast if the AIO container isn't up.)

**Container targeting is automatic** — `cypress.config.js` resolves the target container from `cypress.env.json` (`mysql.docker_container`, currently `CCTC_REDCap_Docker`), with a CI-set `CYPRESS_REDCAP_CONTAINER` taking precedence. You don't need the wrapper for that; it's only the `ELECTRON_RUN_AS_NODE` issue that requires it.

**Raw `npx cypress open` / `run` also work** — but only from a shell where `ELECTRON_RUN_AS_NODE` isn't set (a plain Terminal.app / iTerm). Check with `echo $ELECTRON_RUN_AS_NODE` (empty = fine; `1` = use the `:local` scripts, or prefix `env -u ELECTRON_RUN_AS_NODE`). The `:local` scripts work in **both** kinds of shell, so they're the reliable default.

Local Cypress uses your host binary (`~/Library/Caches/Cypress/15.10.0`) against your live working-tree specs; Docker is touched only for `docker exec` into the AIO container. Any extra Cypress args pass straight through.

### AIO runner image (`cypress-runner-aio`)

Mirrors CI: Cypress + `rctf` + `redcap_rsvc` **baked into the image**, reaching the AIO container over `--network host` + the mounted Docker socket. Config comes from [`cypress_runner/docker-compose.yml`](cypress_runner/docker-compose.yml) (defaults `REDCAP_CONTAINER=CCTC_REDCap_Docker`, `baseUrl=https://localhost:8443`).

```bash
cd cypress_runner
cp .env.example .env

# build once — forwards your ssh-agent to clone the private rctf / redcap_rsvc deps
docker compose build --ssh default

docker compose run --rm cypress          # whole suite (report → cypress_runner/results/)
docker compose run --rm cypress --spec \
  "redcap_rsvc/Feature Tests/C/Randomization_30/C.3.30.0200. - Randomization project enable.feature"
```

**Run the prebuilt image instead of building** (no SSH, no rebuild) — set in `cypress_runner/.env`:

```bash
CYPRESS_IMAGE=ghcr.io/cctc-team/redcap_cypress/cypress-runner-aio:15.10.0
```

then `docker compose pull && docker compose run --rm cypress [--spec ...]`.

To run only one External Module's tests, set `EM_MODULE=<module_dir>`. Full details, config, and the `EM_MODULE` flow: [`cypress_runner/README.md`](cypress_runner/README.md).

**No interactive `open` with the image.** The runner is built `FROM cypress/included:15.10.0` — a headless image whose entrypoint is a run-only script that passes extra args straight to `cypress run`. `cypress open` needs a GUI/display (no X11/VNC is wired, and it's impractical on Docker Desktop for macOS). For interactive work use the local path.

> **macOS caveat:** `network_mode: host` behaves differently on Docker Desktop for Mac than on CI's Linux. If `https://localhost:8443` isn't reachable from inside the runner on your machine, use the **local Cypress** path (reliable on macOS). CI runs the image on Linux, where host networking works natively.

---

## Test Reports (Mochawesome)

Test results are automatically saved as JSON in `cypress/results/json/` after each run. To generate a combined HTML report:

```bash
npm run report
```

This creates `cypress/results/html/test-report.html` — open it in a browser to view pass/fail results, durations, and error details.

To customise the report filename per run:

```bash
REPORT_NAME=v17.5.9-smoke npm run test:local -- --browser chrome --spec "..."
```

To clear old results before a fresh run:

```bash
npm run report:clean
```

---

## NPM Scripts Reference

| Script | Description |
|--------|-------------|
| `clean` | Delete `node_modules`, `redcap_rsvc`, `package-lock.json` and reinstall |
| `redcap_rsvc:install` | Clean install and move RSVC files into place |
| `redcap_rsvc:move_files` | Move RSVC from `node_modules` to `redcap_rsvc/` and copy fixtures |
| `redcap_rsvc:validate_features` | Validate Gherkin feature files |
| `redcap_rsvc:single_test` | Run a single RSVC test (Configuration Check) |
| `redcap_rsvc:all_tests` | Run all RSVC tests with recording |
| `report:clean` | Clear old test results |
| `report:merge` | Merge individual JSON results into a single file |
| `report:generate` | Generate HTML report from merged JSON |
| `report` | Run merge + generate (produces `cypress/results/html/test-report.html`) |

---

## GitHub Actions / CI Workflow

Tests run automatically via [.github/workflows/cypress-tests-aio.yml](.github/workflows/cypress-tests-aio.yml) — the **AIO (all-in-one) two-image pipeline**. The green/red badge at the top of this README reflects the latest run of this workflow on `redcap_val`.

Instead of building a 3-container `docker compose` stack and running `npm ci` on the host, each shard boots a single self-contained **redcap-aio** container (REDCap + MariaDB + MailHog via supervisord) and runs its baked spec slice inside a prebuilt **cypress-runner-aio** image (`rctf` + `redcap_rsvc` baked in). There is no host `npm ci` and no workspace bind-mount.

### Triggers

- **Push** to the `redcap_val` branch (Markdown, `LICENSE`, `.gitignore`, and `docs/**` changes are ignored)
- **Manual** via the Actions tab (`workflow_dispatch`) — optionally pin `runner_tag` to re-test an existing runner image without rebuilding

### Single-feature runs (`spec` and `rsvc_ref`)

Two more optional dispatch inputs test one feature without editing the workflow or `package-lock.json`:

| Input | Effect |
|-------|--------|
| `spec` | Run only this spec (path relative to `redcap_cypress`; comma-separate several), in one job instead of 8 shards |
| `rsvc_ref` | Bake this `CCTC-team/redcap_rsvc` branch, tag or commit into the runner image in place of the locked version, e.g. a feature branch not yet in a `cctc_*` tag. Can't be combined with `runner_tag` |

```bash
gh workflow run cypress-tests-aio.yml --repo CCTC-team/redcap_cypress --ref redcap_val \
  -f rsvc_ref=B.6.7.2700 \
  -f spec="redcap_rsvc/Feature Tests/B/Online Designer_7/B.6.7.2700. - Special Functions.feature"
```

Either input makes it a **custom run**, which is kept apart from the normal pipeline:

- it has its own concurrency group, so it never cancels a normal run on the same branch (including `redcap_val`), and isn't cancelled by one;
- its runner image is tagged `<sha>-run<run id>` only: never `latest`, `RUNNER_TAG` or the plain per-commit tag. Image pruning is skipped, and when a normal run prunes, custom images are counted separately (newest 3 kept), so they never push out the previous normal image;
- it doesn't publish a report to Pages, and doesn't prune artifacts. Read the result from the run's log, its `cypress-aio-shard-1-results` artifact, and on failure the `cypress-aio-shard-1-screenshots` artifact.

The spec runs once through `cypress run`, without the retry harness the shards use.

### What the workflow does

1. **`build-runner`** — builds and pushes the `cypress-runner-aio` image from **this commit**, tagging it with the immutable per-commit short SHA (plus `latest` on the default branch). Private `github:` deps (`rctf`, `redcap_rsvc`) are cloned via a BuildKit SSH/token secret (`CCTC_TEAM_PAT`) that is never persisted into the image. Old image versions are pruned by [`scripts/prune-runner-images.sh`](scripts/prune-runner-images.sh): it keeps the newest 2 normal images and, separately, the newest 3 custom-run (`<sha>-run<id>`) images, never deletes `latest` or `RUNNER_TAG`, and deletes untagged versions. Skipped when a manual dispatch pins an existing `runner_tag`.
2. **`cypress-tests`** (matrix of `SHARD_TOTAL=8` shards) — each shard `needs:` the build and pulls that **exact per-commit SHA** tag (never `:latest`, avoiding the old build/test race). It pulls the `redcap-aio` image (`:latest`), boots it (`-p 8443:8443 -p 8025:8025`, volume `cctc_mariadb_data`), waits for HTTPS on `:8443`, then runs the runner container over `--network host` with the Docker socket mounted. Both pulls are **staggered by shard index and retried with backoff**: 8 shards authenticating as the same account and pulling the same multi-GB image simultaneously trips GHCR's secondary rate limit, which surfaces mid-transfer as a misleading `pull access denied ... repository does not exist or may require 'docker login'` rather than as a rate-limit error. The runner enumerates its `SHARD_INDEX/SHARD_TOTAL` spec slice and runs it with up to `CYPRESS_MAX_ATTEMPTS=3` retries, reaching the AIO container's DB/files via `docker exec`. A failing spec fails only that shard (`fail-fast: false`).
3. **`publish-report`** — downloads every shard's mochawesome JSON (kept in per-shard subdirs to avoid basename collisions), resolves the **REDCap version under test** (each shard records it in `redcap_version.txt`), and merges them into a combined report. Reports are **versioned by REDCap version and preserved across runs**: the job restores the accumulated site from a `pages-store` branch, writes this run's report to `<version>/redcap_v<version>.html`, regenerates a root version index (newest first, `(latest)` marked), force-pushes the snapshot back, and deploys the whole tree to **GitHub Pages**. Browse at `https://cctc-team.github.io/redcap_cypress/`; each version's report is at `/<version>/redcap_v<version>.html` (the bare `/<version>/` URL redirects there).
4. **`prune-artifacts`** — best-effort housekeeping (`continue-on-error`, so an API blip never reds a passing run): deletes workflow artifacts from all but the latest `KEEP_RUNS` (2) runs, so per-shard results/screenshots don't grow unbounded in Actions storage. Independent of `build-runner`'s GHCR **image** pruning.

### Configurable env vars (top of the workflow)

| Variable | Default | Purpose |
|----------|---------|---------|
| `SHARD_TOTAL` | `8` | Number of parallel shards (also update the `matrix.shard` list) |
| `AIO_IMAGE` | `ghcr.io/cctc-team/cctc_redcap_docker/redcap-aio:latest` | The all-in-one REDCap image under test |
| `IMAGE_NAME` | `cctc-team/redcap_cypress/cypress-runner-aio` | GHCR repo for the runner image built by `build-runner` |
| `RUNNER_TAG` | `15.10.0` | Kept in lockstep with the `cypress/included` base tag in `cypress_runner/Dockerfile` |

The `redcap-aio` and `cypress-runner-aio` images must target the **same REDCap version**. `rctf` and `redcap_rsvc` versions are pinned in `package.json` / `package-lock.json` and baked into the runner image, not set via workflow env vars.

### Stability controls (per-run env passed to the runner)

| Variable | Default | Purpose |
|----------|---------|---------|
| `CYPRESS_MAX_ATTEMPTS` | `3` | Max retry attempts per failed spec |
| `CYPRESS_STALL_MS` | `3600000` | Watchdog: if no spec report is written for the interval, kill the hung Cypress and retry the specs that did not finish (counts as an attempt). Without a spec list, abort the run instead. Keep it above the slowest spec (B.4.8.0300, ~48 min) |
| `RUNNER_BROWSER` | `chromium` | Browser used for headless runs |

### Required repository secrets

| Secret | Used for |
|--------|----------|
| `CCTC_TEAM_PAT` | Cloning private `github:` deps into the runner image, GHCR login, and image-version pruning |
| `GITHUB_TOKEN` | GHCR login for the `build-runner` push (built-in) |

### Artifacts

| Artifact | When | Path |
|----------|------|------|
| `cypress-aio-shard-<n>-results` | always | per-spec mochawesome JSON (`results/json/*.json`) plus HTML (`results/html/**`) — 7-day retention |
| `cypress-aio-shard-<n>-screenshots` | on failure | `screenshots/` — 7-day retention |
| Versioned HTML report | always | accumulated on the `pages-store` branch and published to GitHub Pages by `publish-report` at `/<REDCap version>/redcap_v<version>.html` |

A separate workflow, [.github/workflows/build-cypress-runner-aio.yml](.github/workflows/build-cypress-runner-aio.yml), can build the runner image on manual dispatch; its push trigger is disabled so it no longer double-builds against the test workflow.

---

## Key Dependencies

| Package | Purpose |
|---------|---------|
| [rctf](https://github.com/CCTC-team/rctf) | REDCap Cypress Test Framework - core testing framework |
| [redcap_rsvc](https://github.com/CCTC-team/redcap_rsvc) | RSVC automated feature tests |
| [@badeball/cypress-cucumber-preprocessor](https://github.com/badeball/cypress-cucumber-preprocessor) | Gherkin/Cucumber support for Cypress |
| [cypress](https://www.cypress.io/) | E2E testing framework (peer dependency, `^15.10.0`) |
| cypress-file-upload | File upload support for Cypress tests |
| [mochawesome](https://github.com/adamgruber/mochawesome) | HTML/JSON test report generation |
| mochawesome-merge | Merges multiple Mochawesome JSON files |
| mochawesome-report-generator | Generates HTML reports from merged JSON |