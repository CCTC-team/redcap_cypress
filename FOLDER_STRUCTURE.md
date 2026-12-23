# REDCap Cypress Folder Structure

This document describes the structure of the `redcap_cypress` repository - the CCTC automated testing suite for REDCap using Cypress and Gherkin feature files.

## Root Directory

| File/Folder | Description |
|-------------|-------------|
| `cypress.config.js` | Local copy of the example below (not in git). Cypress configuration with custom Node tasks. Contains `baseUrl` (REDCap instance URL) and `mailHogUrl` (MailHog web UI URL) — update these to match your setup |
| `cypress.config.js.example` | Cypress configuration template (copy to `cypress.config.js`). CI uses this file, so make shared changes here too |
| `cypress.env.json` | Local copy of the example below (not in git): users, MySQL connection, REDCap version |
| `cypress.env.json.example` | Example environment variables (copy to `cypress.env.json`) |
| `package.json` | NPM dependencies and scripts |
| `package-lock.json` | NPM dependency lock file |
| `README.md` | Main documentation |
| `FOLDER_STRUCTURE.md` | This file |
| `CLAUDE.md` | Guidance for Claude Code |
| `CONTRIBUTING.md` | Contribution guidelines |
| `LICENSE` | MIT License |
| `CITATION.cff` | Citation information |
| `update-dependencies-and-commit.sh` | Vanderbilt's script for updating the `rctf` and `redcap_rsvc` pins from their `marks-changes` branches |
| `.nycrc` | NYC (code coverage) configuration |
| `.gitignore` | Git ignore rules |
| `.whitesource` | WhiteSource security configuration |

## Key Directories

### `/cypress`

Main Cypress testing directory.

| Subfolder | Description |
|-----------|-------------|
| `features/` | Feature files kept in this repo (currently none, only `e2e.js`) |
| `fixtures/` | Test data files populated by `npm run redcap_rsvc:install` (not in git) |
| `support/` | Cypress support files and step definitions |
| `downloads/` | Files downloaded during test runs (not in git) |
| `results/` | Mochawesome JSON and HTML reports (not in git) |
| `screenshots/` | Screenshots captured on test failures (not in git) |

### `/cypress/fixtures`

Test data files copied from `redcap_rsvc/Files/` during installation.

| Subfolder | Description |
|-----------|-------------|
| `cdisc_files/` | CDISC ODM import/export test files |
| `dictionaries/` | Data dictionary CSV files for project creation |
| `expected_exports/` | Verified reference files that exports are compared with |
| `import_files/` | CSV and other files used for data import tests |
| `schemas/` | Schemas used to validate exported files |

### `/cypress/support`

| File/Folder | Description |
|-------------|-------------|
| `commands.js` | Custom Cypress commands |
| `e2e.js` | E2E test configuration and global hooks |
| `step_definitions/` | Gherkin step definition files |

### `/cypress/support/step_definitions`

| File | Description |
|------|-------------|
| `index.js` | Loads rctf and its step definitions |
| `rctf.js` | Initializes rctf with `cypress.env.json` |
| `noncore.js` | CCTC additional step definitions for non-core features |
| `external_module.js` | The two To-Do List steps shared by every External Module |

Each External Module keeps its other step definitions in its own repo, under `automated_tests/step_definitions/`.

### `/redcap_rsvc`

RSVC (Regulatory & Software Validation Committee) automated feature tests. Installed via `npm run redcap_rsvc:install` from [CCTC-team/redcap_rsvc](https://github.com/CCTC-team/redcap_rsvc). Not in this repo's git.

| Item | Description |
|------|-------------|
| `Feature Tests/` | Gherkin `.feature` files organized by section (A, B, C, D). Files with `REDUNDANT` in the name are superseded and not run |
| `Files/` | Fixture files, copied to `cypress/fixtures/` |
| `URS/` | User Requirement Specification |
| `docs/` | Additional RSVC documentation |
| `README.md` | RSVC documentation |
| `package.json` | RSVC package metadata |
| `CITATION.cff` | Citation information |
| `compare_cloud_results.sh` | Compare cloud CI test results |
| `create_issues.sh` | Create GitHub issues from test results |
| `find_feature_changes.sh` | Detect changed feature files |
| `get_cloud_results.js` | Fetch cloud CI test results |
| `push_lines_changes.sh` | Push line-level changes |

#### Feature Test Sections

| Section | Focus |
|---------|-------|
| **A** | Configuration, user management, admin assignment, project setup, security, field validation, file repository, draft mode, e-consent, eDocs |
| **B** | Project configuration, user roles/privileges, field/instrument design, survey setup |
| **C** | File repository, e-consent, randomization, project status, data quality, record locking, e-signatures, reporting, eDocs |
| **D** | Two-factor auth, action tags, alerts, automated invitations, branching logic, codebook, data access groups, piping, smart variables, scheduling, and more |

### `/docker_bin`

MySQL wrappers and Docker images used by the tests. The wrappers take the container name from `mysql.docker_container` in `cypress.env.json` (default `CCTC_REDCap_Docker`).

| File/Folder | Description |
|-------------|-------------|
| `mysql` | Wrapper that runs `mysql` inside the REDCap container. `CYPRESS_MYSQL_CONTAINER` overrides the container name |
| `mysqldump` | Wrapper that runs `mysqldump` inside the REDCap container |
| `cypress-runner/` | Local-only runner that imitates CI's Linux browser environment |
| `stat-validators/` | Image with R and PSPP, used to check the syntax of R and SPSS exports |

### `/cypress_runner`

The runner image used by CI, with `rctf` and `redcap_rsvc` baked in. See its [README](cypress_runner/README.md).

| File | Description |
|------|-------------|
| `Dockerfile` | Builds the image from `cypress/included` |
| `docker-compose.yml` | Runs the image locally against the REDCap container |
| `entrypoint.sh` | Waits for REDCap, runs the specs and builds the report |
| `.env.example` | Example settings (copy to `.env`) |
| `flaky-tests.md` | Notes on flaky tests |

### `/scripts`

| File | Description |
|------|-------------|
| `run-local.sh` | Runs Cypress on the host against the REDCap container |
| `list-specs.js` | Lists the specs to run, or one CI shard's share of them |
| `rerun-failed.js` | Runs a list of specs, retries failures and recovers from a hung Cypress |

### `/docbuilder`

Documentation builder tool for generating test documentation from feature files.

| File/Folder | Description |
|-------------|-------------|
| `config.json` | Configuration for the main REDCap validation report |
| `redcap_*.json` | Configuration for each External Module's report |
| `feature_template.md` | Markdown template for individual feature docs |
| `output_template.md` | Markdown template for output documents |
| `output/` | Generated documentation output |

### `/feature_tests_output`

An archived test report for REDCap v13.8.1. Current reports go to `cypress/results/` and GitHub Pages.

### `/test_db`

Files that rctf generates at run time, such as the database seed (not in git).

### User Requirement Specification (moved)

The User Requirement Specification now lives in [redcap_rsvc `URS/`](https://github.com/CCTC-team/redcap_rsvc/tree/redcap_val/URS), next to the feature files it specifies.

### `/docs`

A page that redirects to Vanderbilt's rctf documentation.

### `/.circleci`

Leftover CircleCI install files. CI now runs on GitHub Actions.

### `/.github`

GitHub-specific configuration: workflows, issue template, and CI documentation in `docs/`.

## Images

| File | Description |
|------|-------------|
| `CoreTestWorkflow.png` | Core test workflow diagram |
| `REDCapCypressTestEnvironment.png` | Test environment diagram |
| `test-environment.png` | Test environment overview |
| `thumbnail.png` | Repository thumbnail |

## NPM Scripts

### Setup & Maintenance

| Script | Description |
|--------|-------------|
| `clean` | Delete `node_modules`, `redcap_rsvc`, `package-lock.json` and reinstall. Don't use it if `redcap_rsvc/` is a git clone with local work |
| `redcap_rsvc:install` | Same as `redcap_rsvc:move_files` |
| `redcap_rsvc:move_files` | Move RSVC from `node_modules` to `redcap_rsvc/` and copy fixtures |

### Running Tests Locally

| Script | Description |
|--------|-------------|
| `test:local` | Run the suite, or `-- --spec "..."` for one spec, against the local REDCap container |
| `open:local` | Open the Cypress UI against the local REDCap container |
| `test:retry-failed` | Run a list of specs with retries, as CI does |
| `validators:build` | Build the `redcap-stat-validators` image |

### Reports

| Script | Description |
|--------|-------------|
| `report` | Merge the JSON results and generate the HTML report |
| `report:merge` | Merge the JSON results only |
| `report:generate` | Generate the HTML report from the merged JSON |
| `report:clean` | Delete `cypress/results` |

### Running RSVC Tests

| Script | Description |
|--------|-------------|
| `redcap_rsvc:single_test` | Run the Configuration Check test in Chrome |
| `redcap_rsvc:all_tests` | Run all RSVC tests with recording and parallelism |
| `redcap_rsvc:run_official_tests` | Run all RSVC tests (continues on failure) |

### RCTF Step Definition Tests

| Script | Description |
|--------|-------------|
| `rctf:install_server` | Install `http-server` for RCTF test pages |
| `rctf:run_server` | Start RCTF static test server on port 6060 |
| `rctf:test_server` | Install and start the RCTF test server |
| `rctf:get_step_features` | Copy RCTF step test features into `cypress/features/tests/` |
| `rctf:run_step_tests` | Copy step features and run RCTF step tests |
| `rctf:run_official_step_tests` | Copy step features and run them with cloud recording |
| `rctf:launch_tests` | Run RCTF step tests against localhost:6060 |
| `rctf:official_tests` | Run RCTF step tests with cloud recording |
| `rctf:write_step_tests` | Open Cypress UI for writing/debugging RCTF step tests |

## Dependencies

### Runtime Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| **rctf** | `CCTC-team/rctf#cctc_v1.0.20` | REDCap Cypress Test Framework (core step definitions) |
| **redcap_rsvc** | `CCTC-team/redcap_rsvc#cctc_v1.0.24` | RSVC automated feature tests |
| **@badeball/cypress-cucumber-preprocessor** | `^24.0.0` | Gherkin/Cucumber support for Cypress |
| **adm-zip** | `^0.5.16` | ZIP file handling for test operations |

### Dev Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| **cypress-axe** | `^1.7.0` | Accessibility checks in Cypress |
| **cypress-file-upload** | `^5.0.8` | File upload support for Cypress |
| **del-cli** | `^6` | File/directory deletion for build scripts |
| **mochawesome** | `^7.1.4` | Test result reporter |
| **mochawesome-merge** | `^5.1.1` | Merges per-spec JSON results |
| **mochawesome-report-generator** | `^6.3.2` | Generates the HTML report |
| **move-cli** | `^2` | File/directory moving for build scripts |
| **wait-on** | `^8.0.5` | Waits for a server to respond |

### Peer Dependencies

| Package | Version | Purpose |
|---------|---------|---------|
| **cypress** | `^15.10.0` | E2E testing framework |
