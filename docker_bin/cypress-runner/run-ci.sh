#!/usr/bin/env bash
#
# Emulate the GitHub `cypress-tests-aio.yml` workflow locally.
#
# Unlike run.sh (which does a plain `cypress run` over whatever --spec you pass),
# this reproduces what a push actually runs:
#   * shards the spec set via SHARD_INDEX/SHARD_TOTAL (list-specs slicing), and
#   * runs each shard through `npm run test:retry-failed` — the SAME wrapper CI
#     uses, which reruns failed specs up to CYPRESS_MAX_ATTEMPTS times and has the
#     stall watchdog — with the same shard count, attempt limit and stall limit as CI.
#
# Shards run one at a time against your already-running all-in-one REDCap container
# (CCTC_REDCap_Docker). CI runs them in parallel, each with its own container, but the
# retry wrapper + correct per-shard spec set is what reproduces pass/fail. Override
# REDCAP_CONTAINER / MYSQL_CONTAINER to target another container.
#
# Spec set:
#   * Specs come from your working tree, not the redcap_rsvc version CI pins.
#   * It is CORE-ONLY (redcap_rsvc A-D + cypress/features), matching CI's runner
#     image, which has no EM modules. Your local redcap_source/
#     modules would otherwise add ~183 EM specs and shift the slicing. Set
#     INCLUDE_MODULES=1 to use the real scripts/list-specs.js instead.
#
# Usage (from the redcap_cypress directory):
#   ./docker_bin/cypress-runner/run-ci.sh            # all 8 shards, one at a time
#   ./docker_bin/cypress-runner/run-ci.sh 3          # only shard 3
#   ./docker_bin/cypress-runner/run-ci.sh 2 4        # shards 2 and 4
#   SHARD_TOTAL=4 ./docker_bin/cypress-runner/run-ci.sh   # override shard count
#   FORCE_NPM_CI=1 ./docker_bin/cypress-runner/run-ci.sh  # fresh dep install
#   INCLUDE_MODULES=1 ./docker_bin/cypress-runner/run-ci.sh  # include EM specs
set -euo pipefail

# PARALLEL=1 used isolated stacks that no longer exist. Stop rather than ignore it, so
# the run can't reset the database of your own REDCap container by surprise.
if [ "${PARALLEL:-0}" = "1" ]; then
  echo "ERROR: PARALLEL=1 was removed: the per-shard stacks it needed no longer exist." >&2
  exit 1
fi

IMAGE=cctc-cypress-runner:15.10.0
HERE="$(cd "$(dirname "$0")" && pwd)"
CYPRESS_DIR="$(cd "$HERE/../.." && pwd)"   # .../CCTC_REDCap_Docker/redcap_cypress
CCTC_DIR="$(cd "$CYPRESS_DIR/.." && pwd)"  # .../CCTC_REDCap_Docker
SOCK="$(docker context inspect --format '{{.Endpoints.docker.Host}}' | sed 's#unix://##')"

# The all-in-one container runs REDCap + MariaDB together, so the HTTP app and the
# DB/file docker-exec target are the same container.
REDCAP_CONTAINER="${REDCAP_CONTAINER:-CCTC_REDCap_Docker}"
MYSQL_CONTAINER="${MYSQL_CONTAINER:-$REDCAP_CONTAINER}"

SHARD_TOTAL="${SHARD_TOTAL:-8}"        # keep equal to SHARD_TOTAL in cypress-tests-aio.yml
SHARDS="${*:-}"                     # e.g. "3" or "2 4"; empty => all 1..SHARD_TOTAL
if [ -z "$SHARDS" ]; then
  SHARDS="$(seq 1 "$SHARD_TOTAL" | tr '\n' ' ')"
fi

echo "== building $IMAGE (native arch) =="
docker build -t "$IMAGE" "$HERE"

if ! docker ps --format '{{.Names}}' | grep -q "^${REDCAP_CONTAINER}$"; then
  echo "ERROR: $REDCAP_CONTAINER is not running. Start the AIO stack first:" >&2
  echo "  (cd $CCTC_DIR/redcap_docker_aio && docker compose up -d)" >&2
  exit 1
fi

echo "== emulating CI: shards [$SHARDS] of $SHARD_TOTAL, sequential, retry wrapper (chromium) =="
docker run --rm \
  --network host \
  --shm-size=2g \
  -v "$SOCK":/var/run/docker.sock \
  -v "$CCTC_DIR":/work \
  -v cctc_cypress_node_modules:/work/redcap_cypress/node_modules \
  -w /work/redcap_cypress \
  -e FORCE_NPM_CI="${FORCE_NPM_CI:-0}" \
  -e INCLUDE_MODULES="${INCLUDE_MODULES:-0}" \
  -e SHARDS="$SHARDS" \
  -e SHARD_TOTAL="$SHARD_TOTAL" \
  -e CYPRESS_REDCAP_CONTAINER="$REDCAP_CONTAINER" \
  -e CYPRESS_MYSQL_CONTAINER="$MYSQL_CONTAINER" \
  -e CYPRESS_BROWSER=chromium \
  -e CYPRESS_MAX_ATTEMPTS=3 \
  -e CYPRESS_DISABLE_RECORDING=1 \
  -e CYPRESS_STALL_MS=3600000 \
  -e CYPRESS_prettyEnabled=true \
  "$IMAGE" \
  bash -c '
    set -e
    export UID
    if [ "$FORCE_NPM_CI" = "1" ] || [ ! -d node_modules/rctf ]; then
      echo "== npm ci (Linux deps) =="
      npm ci
    fi
    if [ "$INCLUDE_MODULES" = "1" ]; then
      LISTER="scripts/list-specs.js"
    else
      LISTER="docker_bin/cypress-runner/list-core-specs.js"
    fi
    OVERALL=0
    for S in $SHARDS; do
      echo ""
      echo "================== SHARD $S / $SHARD_TOTAL =================="
      SHARD_INDEX=$S SHARD_TOTAL=$SHARD_TOTAL node "$LISTER" shard-specs.txt
      echo "--- shard $S specs ---"; cat shard-specs.txt
      if [ ! -s shard-specs.txt ] || [ "$(tr -d "[:space:]" < shard-specs.txt)" = "" ]; then
        echo "shard $S: no specs, skipping"; continue
      fi
      SHARD_INDEX=$S SHARD_TOTAL=$SHARD_TOTAL CYPRESS_GROUP_PREFIX="shard-$S" \
        npm run test:retry-failed -- --spec-file shard-specs.txt || { echo "shard $S finished with failures"; OVERALL=1; }
    done
    echo ""
    echo "================== ALL SHARDS DONE (overall=$OVERALL) =================="
    exit $OVERALL
  '
