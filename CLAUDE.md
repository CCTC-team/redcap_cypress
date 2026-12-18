# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

CCTC's fork of `vanderbilt-redcap/redcap_cypress`: Gherkin feature files run by Cypress against the all-in-one (AIO) REDCap
container from `../redcap_docker_aio/`. The default branch is `redcap_val`; `master` tracks upstream.
README.md covers setup, env variables, the upstream sync history and CI. The parent repos' CLAUDE.md files hold the
git, release and CI rules.

## Commands

The AIO container must be running first: `cd ../redcap_docker_aio && docker compose up -d`.
**Every feature file reseeds the REDCap database**, so a run wipes whatever is in it.

```bash
# One spec (run-local.sh unsets ELECTRON_RUN_AS_NODE and checks the container is up)
npm run test:local -- --browser chrome --spec "redcap_rsvc/Feature Tests/C/Randomization_30/C.3.30.0200. - Randomization project enable.feature"

npm run test:local        # whole suite, including specs of every module checked out in ../redcap_source/modules
npm run open:local        # interactive GUI
npm run report            # merge cypress/results/json/*.json into cypress/results/html/test-report.html
npm run report:clean      # delete old results first, or they end up in the merged report

# A list of specs with CI's retry behaviour (one path per line; not wrapped by run-local.sh)
env -u ELECTRON_RUN_AS_NODE CYPRESS_MAX_ATTEMPTS=3 npm run test:retry-failed -- --spec-file <file>

# Same image as CI (headless only), from cypress_runner/
docker compose build --ssh default                       # needs an ssh-agent key for the private rctf/redcap_rsvc repos
docker compose run --rm cypress --spec "redcap_rsvc/..."
EM_MODULE=<module_dir> docker compose run --rm cypress   # only one External Module's automated_tests
```

There is no linter and no unit test suite. `rctf:*` scripts run rctf's own step tests against static pages on port 6060,
not against REDCap.

- **Don't run `npm run clean` in a working copy**: it deletes `redcap_rsvc/`, which locally may be a git clone with
  uncommitted work, and `package-lock.json`.
- `redcap_rsvc:move_files` is for fresh checkouts and images, where `redcap_rsvc/` doesn't exist yet. It also replaces
  the fixture folders.

## Where the code lives

A test run combines several repos. Fix things in the repo that owns them:

| What | Owner | Where it loads from |
|---|---|---|
| Core step definitions, DB reseed, login | `CCTC-team/rctf` | `node_modules/rctf/` (pinned by tag; edits here are lost) |
| Feature files, fixtures (`Files/`), `URS/` | `CCTC-team/redcap_rsvc` | `redcap_rsvc/` (gitignored here) |
| CCTC extra steps for core REDCap | this repo | `cypress/support/step_definitions/noncore.js` |
| To-Do List steps shared by all External Modules | this repo | `cypress/support/step_definitions/external_module.js` |
| Steps and features of one External Module (EM) | that EM's repo | `../redcap_source/modules/<module>/automated_tests/` |
| REDCap install SQL | `redcap_source` | `../redcap_source/redcap_v<version>/Resources/sql` |

- `cypress/fixtures/` is a gitignored copy of `redcap_rsvc/Files/`. After changing a fixture in `redcap_rsvc/Files/`, copy
  it across, or the test still uses the old one.
- Locally, `redcap_rsvc/` is whatever branch is checked out. CI uses the commit in `package-lock.json`. A local pass
  doesn't prove that CI has the same feature file.

## How a run fits together

- `cypress/support/step_definitions/rctf.js` calls `rctf_initialize()` with `cypress.env.json`. `index.js` requires rctf.
- `package.json` → `cypress-cucumber-preprocessor.stepDefinitions` loads the central steps plus `../[filepart]/step_definitions/**`.
  The second pattern loads an EM's steps only for that EM's own features.
- `cypress/support/e2e.js` resets `edoc_path` in a `beforeEach`, because rctf's reseed blanks it, and overrides `cy.check()` to hide
  leftover logic-suggest popups.
- `testIsolation` is `false`: scenarios in a feature share browser state and depend on the order they run in.
- The browser side can't reach the DB or container files. Steps use `cy.exec` with `docker_bin/mysql` (a `docker exec`
  wrapper), or `cy.task` with Node tasks in `cypress.config.js`, which use `docker exec`/`docker cp`.
- The target container comes from `mysql.docker_container` in `cypress.env.json`. `CYPRESS_REDCAP_CONTAINER` and
  `CYPRESS_MYSQL_CONTAINER` override it.
- `validateFileFormat` checks R and SPSS exports with real engines in the `redcap-stat-validators` image
  (`npm run validators:build`). Without Docker or that image it falls back to a lighter check.
- `redcap_version` in `cypress.env.json` must match the running container and a folder in `../redcap_source/`.

## Things that must change together

- `cypress.config.js` and `cypress.env.json` are gitignored, and CI builds them from the `.example` files. A new Node
  task or setting that exists only in the local copy fails in CI.
- The spec globs exist twice: `specPattern` in `cypress.config.js(.example)` (Cypress) and `PATTERNS`/`IGNORE` in
  `scripts/list-specs.js` (CI sharding).
- The Cypress version: the `cypress/included` base tag in `cypress_runner/Dockerfile` and `RUNNER_TAG` in
  both workflows under `.github/workflows/`.
- An rctf or redcap_rsvc tag: `package.json`, `package-lock.json`, and the versions quoted in README.md and
  FOLDER_STRUCTURE.md.

## Writing features

- rctf rejects `redcap_rsvc` filenames that don't follow `<ID>. - <Description>.feature`. The ID's last part is padded to
  four digits: `A.6.4.0500. - …` for A–C, `D.107.0100. - …` or `D.5.22.0300. - …` for D.
- Check `node_modules/rctf/step_definitions/` for an existing step before adding one to `noncore.js`.
- rctf's table matching is strict: whole-cell text, header columns in page order, logging rows newest first. See "Table
  matching in the synced rctf" in README.md before editing a table step.

## Docbuilder

`docbuilder/run.sh <config>.json` builds a validation report from a GitHub project board with `getval`
(CCTC-team/gh-val). There is one `redcap_*.json` config per product. Each sets the version and the output file name in
`docbuilder/output/`.
