#!/usr/bin/env bash
# Prune old cypress-runner-aio image versions on GHCR.
#
# Replaces actions/delete-package-versions (min-versions-to-keep: 2), which counted
# every version alike: a single-feature run's image (tagged only <sha>-run<run id>,
# from the `spec`/`rsvc_ref` dispatch inputs) took one of the 2 places, so the next
# normal run pruned the previous normal image. Here the two kinds are kept apart:
#
#   normal  - has at least one tag that isn't <sha>-run<id>  -> keep the newest KEEP_NORMAL
#   custom  - every tag is <sha>-run<id>                     -> keep the newest KEEP_CUSTOM
#   untagged (its tags moved to a newer image)               -> delete
#
# A version carrying any tag in PROTECT_TAGS (e.g. "latest 15.10.0") is always kept.
# Best-effort: a failed delete is a warning, never a failed run.
#
# Needs GH_TOKEN with read:packages + delete:packages (CI uses CCTC_TEAM_PAT).
# Dry run locally:  DRY_RUN=true PROTECT_TAGS="latest 15.10.0" bash scripts/prune-runner-images.sh
set -euo pipefail

ORG="${ORG:-CCTC-team}"
PKG="${PKG:-redcap_cypress/cypress-runner-aio}"
KEEP_NORMAL="${KEEP_NORMAL:-2}"
KEEP_CUSTOM="${KEEP_CUSTOM:-3}"
PROTECT_TAGS="${PROTECT_TAGS:-latest}"
DRY_RUN="${DRY_RUN:-false}"

pkg_enc="${PKG//\//%2F}"
api="orgs/${ORG}/packages/container/${pkg_enc}/versions"

# id <TAB> created_at <TAB> comma-separated tags, newest first.
versions="$(gh api --paginate "${api}?per_page=100" \
  --jq '.[] | [(.id|tostring), .created_at, (.metadata.container.tags | join(","))] | @tsv' \
  | sort -t $'\t' -k2,2r)"

normal_kept=0
custom_kept=0
deleted=0

while IFS=$'\t' read -r id created tags; do
  [ -n "$id" ] || continue

  protected=false
  custom=true
  for t in ${tags//,/ }; do
    for p in $PROTECT_TAGS; do
      [ "$t" = "$p" ] && protected=true
    done
    [[ "$t" =~ -run[0-9]+$ ]] || custom=false
  done

  if [ -z "$tags" ]; then
    action=delete; why="untagged"
  elif [ "$protected" = true ]; then
    action=keep; why="protected tag"
    [ "$custom" = true ] || normal_kept=$((normal_kept + 1))
  elif [ "$custom" = true ]; then
    if [ "$custom_kept" -lt "$KEEP_CUSTOM" ]; then
      action=keep; why="custom run, newest ${KEEP_CUSTOM}"; custom_kept=$((custom_kept + 1))
    else
      action=delete; why="custom run, older than the newest ${KEEP_CUSTOM}"
    fi
  else
    if [ "$normal_kept" -lt "$KEEP_NORMAL" ]; then
      action=keep; why="normal, newest ${KEEP_NORMAL}"; normal_kept=$((normal_kept + 1))
    else
      action=delete; why="normal, older than the newest ${KEEP_NORMAL}"
    fi
  fi

  echo "${action}  ${id}  ${created}  [${tags:-untagged}]  (${why})"

  if [ "$action" = delete ]; then
    if [ "$DRY_RUN" = true ]; then
      continue
    fi
    if gh api -X DELETE "${api}/${id}" >/dev/null; then
      deleted=$((deleted + 1))
    else
      echo "::warning::Could not delete image version ${id} [${tags:-untagged}]; continuing."
    fi
  fi
done <<< "$versions"

echo "Done: ${deleted} version(s) deleted$( [ "$DRY_RUN" = true ] && echo ' (dry run: nothing deleted)')."
