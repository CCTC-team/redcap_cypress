#!/usr/bin/env node
const cypress = require('cypress')
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const MAX_ATTEMPTS = parseInt(process.env.CYPRESS_MAX_ATTEMPTS || '3', 10)
const REPORT_DIR = path.join('cypress', 'results', 'json')

function trimSpecPrefix(filename) {
  // "A.2.2.0100. - Create Users_001.json" -> "A.2.2.0100_001.json"
  // "A.2.2.0100. - Create Users.json"     -> "A.2.2.0100.json"
  const m = filename.match(/^(.*?)\s+-\s+.*?(_\d+)?(\.json)$/)
  if (!m) return null
  const prefix = m[1].replace(/\.$/, '')
  return `${prefix}${m[2] || ''}${m[3]}`
}

function renameReports() {
  if (process.env.REPORT_NAME) return
  if (!fs.existsSync(REPORT_DIR)) return
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const renamed = trimSpecPrefix(f)
    if (!renamed || renamed === f) continue
    const src = path.join(REPORT_DIR, f)
    const dst = path.join(REPORT_DIR, renamed)
    // If a trimmed report for this spec already exists (a stale file from a prior
    // retry attempt that pre-run cleanup didn't remove), the freshly written
    // `src` is the newer result and must win. Skipping would leave BOTH on disk,
    // so the feature appears twice in the merged HTML — the older partial attempt
    // (failing scenario shown as pending/stripped, reads as "passed") alongside
    // the real failure. Replace rather than skip.
    if (fs.existsSync(dst)) fs.rmSync(dst, { force: true })
    fs.renameSync(src, dst)
  }
}

// Before re-running a failed spec, delete its stale per-spec report(s) from the
// prior attempt. The mochawesome reporter runs with `overwrite: false`, so a
// retry would otherwise leave the previous report on disk — either as a `_NNN`
// duplicate or as a second report object concatenated into the same file
// (invalid JSON). Both break `mochawesome-merge` and the HTML report. Removing
// the old report first guarantees the retry writes exactly one clean JSON file
// reflecting the latest attempt.
function reportStemsForSpec(specRel) {
  // mochawesome's `[name]` token is the spec basename sans extension, e.g.
  // "A.2.2.0100. - Create Users". renameReports() later trims that to
  // "A.2.2.0100". Target both forms so we catch the file whether or not a prior
  // attempt already renamed it.
  const base = path.basename(specRel).replace(/\.[^.]+$/, '')
  const stems = new Set([base])
  const trimmed = trimSpecPrefix(`${base}.json`)
  if (trimmed) stems.add(trimmed.replace(/\.json$/, ''))
  return stems
}

function removeReportsForSpecs(specs) {
  if (!fs.existsSync(REPORT_DIR) || !specs || !specs.length) return
  // Match by report CONTENT (the spec path baked into each JSON), not by
  // filename. mochawesome's `overwrite:false` counter plus renameReports() make
  // the on-disk name an unreliable key: a stem mismatch leaves the prior
  // attempt's report behind, it survives into the merge, and the feature shows
  // up twice in the HTML. `results[0].fullFile` is the exact spec path, immune
  // to renaming — so we delete every fragment whose spec is being retried.
  const wantBasenames = new Set(specs.map(s => path.basename(s)))
  const stemTargets = new Set()
  for (const s of specs) {
    for (const stem of reportStemsForSpec(s)) stemTargets.add(stem)
  }
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const full = path.join(REPORT_DIR, f)
    let matched = false
    try {
      const report = JSON.parse(fs.readFileSync(full, 'utf8'))
      const fullFile = report.results && report.results[0] && report.results[0].fullFile
      if (fullFile && wantBasenames.has(path.basename(fullFile))) matched = true
    } catch {
      // Unparseable (e.g. concatenated objects from overwrite:false) — fall
      // through to the filename-stem match so we still clean it up.
    }
    if (!matched) {
      // Strip `.json` and any `_NNN` overwrite counter to get the bare stem.
      const stem = f.replace(/\.json$/, '').replace(/_\d+$/, '')
      if (stemTargets.has(stem)) matched = true
    }
    if (matched) fs.rmSync(full, { force: true })
  }
}

// Defense-in-depth after all attempts: guarantee at most one report per spec.
// If a retry's pre-run cleanup ever misses a stale fragment, mochawesome-merge
// concatenates both attempts and the feature appears twice in the HTML — the
// earlier partial attempt (failing scenario stripped to pending, reads as
// "passed") next to the real failure. Keep only the newest (final-attempt)
// report per spec so the merged report reflects the last attempt's true outcome.
function dedupeReportsByFullFile() {
  if (!fs.existsSync(REPORT_DIR)) return
  const byFullFile = new Map() // fullFile -> [{ file, mtime }]
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const full = path.join(REPORT_DIR, f)
    let fullFile
    try {
      const report = JSON.parse(fs.readFileSync(full, 'utf8'))
      fullFile = report.results && report.results[0] && report.results[0].fullFile
    } catch {
      continue // leave unparseable files for the merge step to surface
    }
    if (!fullFile) continue
    if (!byFullFile.has(fullFile)) byFullFile.set(fullFile, [])
    byFullFile.get(fullFile).push({ file: full, mtime: fs.statSync(full).mtimeMs })
  }
  for (const [fullFile, entries] of byFullFile) {
    if (entries.length < 2) continue
    entries.sort((a, b) => b.mtime - a.mtime) // newest (final attempt) first
    const [keep, ...stale] = entries
    console.warn(`Deduping ${entries.length} report fragments for ${fullFile}: keeping newest ${path.basename(keep.file)}, removing ${stale.length} stale.`)
    for (const s of stale) fs.rmSync(s.file, { force: true })
  }
}

// Snapshot mtimes of report files before a run so we can identify which
// reports were produced by *this* attempt (vs prior attempts).
function snapshotReportMtimes() {
  if (!fs.existsSync(REPORT_DIR)) return {}
  const out = {}
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    out[f] = fs.statSync(path.join(REPORT_DIR, f)).mtimeMs
  }
  return out
}

// Read mochawesome JSONs written/updated since `snapshot` and return the
// relative spec paths that had any failures. Used as a fallback when
// cypress.run() returns status:'failed' due to a known post-run config
// crash but the specs themselves already wrote reports to disk.
function readFailedSpecsFromReports(snapshot) {
  if (!fs.existsSync(REPORT_DIR)) return []
  const failed = []
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const fullPath = path.join(REPORT_DIR, f)
    const mtime = fs.statSync(fullPath).mtimeMs
    const prev = snapshot[f]
    if (prev !== undefined && mtime <= prev) continue // not from this attempt
    let report
    try {
      report = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
    } catch {
      continue
    }
    if (!report.stats || report.stats.failures <= 0) continue
    const fullFile = report.results && report.results[0] && report.results[0].fullFile
    if (!fullFile) continue
    failed.push(path.relative(process.cwd(), fullFile))
  }
  return failed
}

// rctf's afterSpecHandler can throw `Unexpected state in afterSpecHandler`
// after a spec has completed and written its report. Depending on how Cypress
// catches it, this surfaces as one of:
//   1. cypress.run() resolves with {status:'failed', message}
//   2. cypress.run() rejects with an Error
//   3. an unhandled promise rejection emitted by the event loop *after*
//      cypress.run() has already resolved with normal results
// It is cosmetic for the specs that finished: their results are already on disk.
// But the handler runs after EVERY spec, so the crash can also end the run early
// and leave later specs unrun. specsToRetryAfterCrash() picks those up.
// In Cypress 15.10 a crash part-way through normally shows up as a hang instead, which
// the watchdog below recovers from. These three paths are the fallback.
// (The sibling `'totalFailed' in undefined` crash from a dropped `results`
// arg in after:run was fixed upstream in rctf cctc_v1.0.0, which forwards
// results to afterRunHandler, so it's no longer detected here.)
const POST_RUN_COSMETIC_CRASH = /Unexpected state in afterSpecHandler/

function isCosmeticCrash(err) {
  const text = err && (err.message || err.stack || String(err))
  return !!text && POST_RUN_COSMETIC_CRASH.test(text)
}

// Capture the cosmetic-crash rejection so the await loop in runSpecs()
// can bail out. CI shards 2/3/4 of run 25113450054 showed cypress.run()
// hangs forever (16+ min) when this rejection escapes — Cypress' internal
// resolve chain is left dangling. Just silencing the rejection keeps the
// process alive but doesn't unblock `await cypress.run()`.
let cosmeticCrashSignal = null
process.on('unhandledRejection', (reason) => {
  if (isCosmeticCrash(reason)) {
    cosmeticCrashSignal = reason
    console.warn('Known rctf/cucumber afterSpecHandler rejection detected (finished specs already wrote reports):')
    console.warn(`  ${(reason && (reason.message || String(reason))).split('\n')[0]}`)
    return
  }
  if (Date.now() < stallRecoveryUntil) {
    // The Cypress run the watchdog just killed can leave promises that reject late.
    console.warn(`Ignoring a rejection from the killed Cypress run: ${(reason && (reason.message || String(reason))).split('\n')[0]}`)
    return
  }
  console.error('Unhandled rejection:', reason)
  process.exit(1)
})

// Race cypress.run() against the cosmetic-crash signal so a dangling
// internal promise inside Cypress can't lock us up.
function runWithCosmeticDetection(cypressPromise) {
  cosmeticCrashSignal = null
  let interval
  const cosmeticPromise = new Promise(resolve => {
    interval = setInterval(() => {
      if (cosmeticCrashSignal) resolve({ __cosmetic: cosmeticCrashSignal })
    }, 100)
  })
  return Promise.race([
    cypressPromise.then(v => ({ __value: v }), e => ({ __error: e })),
    cosmeticPromise,
  ]).finally(() => clearInterval(interval))
}

// Watchdog: if no spec report is written for STALL_MS ms, assume Cypress
// is hung (network stall to dashboard, Chrome freeze, etc.). When this attempt
// was given an explicit spec list, kill the hung Cypress processes and hand the
// specs that wrote no report (the hung one and any not yet started) back to the
// retry loop: the eConsent PDF-viewer stall (C.3.24.0605, runs 49835393167 and
// 50035129645) used to end the whole shard, leaving the specs after it untested.
// Without a spec list we cannot tell what is left, so exit as before and let the
// workflow move on to artifact upload instead of burning the 350-min step
// timeout. Reports for already-completed specs remain on disk either way.
// STALL_MS must stay above the slowest spec (B.4.8.0300 takes ~48 min), because
// the only progress signal is a spec's report, written when the spec ends.
let watchdogTimer = null
let lastProgressTs = Date.now()
// Set while killing a hung or crashed Cypress: its dangling internal promises may reject
// afterwards, and that must not end the whole process.
let stallRecoveryUntil = 0

// [pid, parent pid] of every running process: from /proc on Linux (the CI runner image
// may not have ps), and from ps elsewhere, such as macOS.
function listProcesses() {
  let entries
  try { entries = fs.readdirSync('/proc') } catch {
    const ps = spawnSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8' })
    if (ps.error || ps.status !== 0) {
      console.warn('Could not list processes with ps, so a hung Cypress may still be running. Close it by hand.')
      return []
    }
    return ps.stdout.trim().split('\n')
      .map(line => line.trim().split(/\s+/).map(Number))
      .filter(([pid]) => pid !== ps.pid) // ps lists itself
  }
  const out = []
  for (const e of entries) {
    if (!/^\d+$/.test(e)) continue
    let stat
    try { stat = fs.readFileSync(`/proc/${e}/stat`, 'utf8') } catch { continue }
    // Field 4 is the parent PID; the command name (field 2) can contain spaces and
    // parentheses, so parse after its closing ')'.
    out.push([parseInt(e, 10), parseInt(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1], 10)])
  }
  return out
}

// PIDs of every process below rootPid.
function descendantPids(rootPid) {
  const children = new Map()
  for (const [pid, ppid] of listProcesses()) {
    if (!children.has(ppid)) children.set(ppid, [])
    children.get(ppid).push(pid)
  }
  const out = []
  const queue = [rootPid]
  while (queue.length) {
    for (const c of children.get(queue.shift()) || []) {
      out.push(c)
      queue.push(c)
    }
  }
  return out
}

// Kill everything cypress.run() started (the Cypress app, the browser, Xvfb). This
// leaves the Cypress module in this process unusable: DISPLAY still points at the
// killed Xvfb, and @cypress/xvfb still believes it is running. So the next attempt
// must run in a new process (see runAttempt). There, the left-over Xvfb lock file is
// harmless: @cypress/xvfb moves on to the next free display number.
function killCypressProcesses() {
  const pids = descendantPids(process.pid)
  for (const pid of pids) {
    try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
  }
  console.error(`Killed ${pids.length} Cypress process(es).`)
}

// Basenames of the specs that wrote a report since `snapshot`, i.e. that ran to
// the end in this attempt (passed or failed).
function specsWithReports(snapshot) {
  const done = new Set()
  if (!fs.existsSync(REPORT_DIR)) return done
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const fullPath = path.join(REPORT_DIR, f)
    const prev = snapshot[f]
    if (prev !== undefined && fs.statSync(fullPath).mtimeMs <= prev) continue
    try {
      const report = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
      const fullFile = report.results && report.results[0] && report.results[0].fullFile
      if (fullFile) done.add(path.basename(fullFile))
    } catch { /* unparseable: treat as not finished */ }
  }
  return done
}

// After an afterSpecHandler crash: the specs that failed, plus the ones that wrote
// no report because the run ended before they finished. Without the second group
// they would count as passed although they never ran.
function specsToRetryAfterCrash(specs, snapshot) {
  const failed = readFailedSpecsFromReports(snapshot)
  const done = specsWithReports(snapshot)
  // Only real files can be matched to a report. A glob, or no list at all, can't.
  const files = (specs || []).filter(s => fs.existsSync(s) && fs.statSync(s).isFile())
  if (!specs || !specs.length || files.length < specs.length) {
    console.warn('WARNING: not every spec was given as an exact file path, so specs that never ran because of this crash cannot be detected. Check the number of specs in the report.')
  }
  const unfinished = files.filter(s => !done.has(path.basename(s)))
  if (unfinished.length) {
    console.error(`${unfinished.length} spec(s) have no report from this attempt and will be treated as failed:`)
    unfinished.forEach(s => console.error('  -', s))
  }
  return [...failed, ...unfinished]
}

function latestReportMtime() {
  if (!fs.existsSync(REPORT_DIR)) return 0
  let max = 0
  for (const f of fs.readdirSync(REPORT_DIR)) {
    if (!f.endsWith('.json')) continue
    const m = fs.statSync(path.join(REPORT_DIR, f)).mtimeMs
    if (m > max) max = m
  }
  return max
}

// Resolves with { __stalled: true } when Cypress stalls and `canRecover` is set
// (runSpecs then kills Cypress and retries); otherwise exits the process, as before.
function startWatchdog(canRecover) {
  const stallMs = parseInt(process.env.CYPRESS_STALL_MS || '900000', 10) // 15 min
  if (watchdogTimer) clearInterval(watchdogTimer)
  lastProgressTs = Date.now()
  let lastSeenMtime = latestReportMtime()
  return new Promise(resolve => {
    watchdogTimer = setInterval(() => {
      const now = Date.now()
      const m = latestReportMtime()
      if (m > lastSeenMtime) {
        lastSeenMtime = m
        lastProgressTs = now
      }
      if (now - lastProgressTs > stallMs) {
        const mins = Math.round(stallMs / 60000)
        if (canRecover) {
          console.error(`\n=== WATCHDOG: no new spec report for ${mins} min — Cypress appears hung. Killing it and retrying the specs that did not finish. ===`)
          stopWatchdog()
          resolve({ __stalled: true })
          return
        }
        console.error(`\n=== WATCHDOG: no new spec report for ${mins} min — Cypress appears hung. Forcing exit so workflow can proceed to artifact upload. ===`)
        process.exit(2)
      }
    }, Math.min(60000, Math.max(1000, Math.floor(stallMs / 4)))).unref() // .unref so it doesn't keep the event loop alive on its own
  })
}

function stopWatchdog() {
  if (watchdogTimer) {
    clearInterval(watchdogTimer)
    watchdogTimer = null
  }
}

function parseArgs(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--spec') out.spec = argv[++i]
    else if (a === '--spec-file') out.specFile = argv[++i]
    else if (a === '--browser') out.browser = argv[++i]
    else if (a === '--config') out.config = argv[++i]
    else if (a === '--env') out.env = argv[++i]
    else if (a === '--config-file') out.configFile = argv[++i]
    else if (a === '--attempt-file') out.attemptFile = argv[++i] // internal, see runAttempt
  }
  return out
}

const cliArgs = parseArgs(process.argv.slice(2))

let initialSpec = null
if (cliArgs.specFile) {
  initialSpec = fs.readFileSync(cliArgs.specFile, 'utf8')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
} else if (cliArgs.spec) {
  initialSpec = cliArgs.spec.split(',')
}

async function runSpecs(specs, attempt) {
  const opts = {
    browser: cliArgs.browser || process.env.CYPRESS_BROWSER || 'chrome',
  }
  if (cliArgs.config) opts.config = cliArgs.config
  if (cliArgs.configFile) opts.configFile = cliArgs.configFile
  if (cliArgs.env) opts.env = cliArgs.env
  if (specs && specs.length) opts.spec = specs

  // Dashboard recording can stall the runner mid-run if the connection
  // to api.cypress.io hangs. Set CYPRESS_DISABLE_RECORDING=1 to bypass.
  if (process.env.CYPRESS_RECORD_KEY && !process.env.CYPRESS_DISABLE_RECORDING) {
    opts.record = true
    opts.key = process.env.CYPRESS_RECORD_KEY
    const groupPrefix = process.env.CYPRESS_GROUP_PREFIX || 'core-tests'
    opts.group = `${groupPrefix}-attempt-${attempt}`
    if (process.env.GITHUB_RUN_ID) {
      const base = `${process.env.GITHUB_RUN_ID}-${process.env.GITHUB_RUN_ATTEMPT || 1}`
      opts.ciBuildId = `${base}-attempt-${attempt}`
    }
  } else if (process.env.CYPRESS_DISABLE_RECORDING) {
    console.log('CYPRESS_DISABLE_RECORDING set — running without --record/--key.')
  }

  // On a retry, drop the failing specs' prior reports so this attempt's reports
  // replace (rather than concatenate with / duplicate) them. Attempt 1 has no
  // prior reports for these specs, so skip the scan.
  if (attempt > 1 && specs && specs.length) removeReportsForSpecs(specs)

  const reportSnapshot = snapshotReportMtimes()

  const canRecover = !!(specs && specs.length)
  const stalled = startWatchdog(canRecover)
  const outcome = await Promise.race([runWithCosmeticDetection(cypress.run(opts)), stalled])
  stopWatchdog()

  // Case (4): the watchdog saw no new report for STALL_MS. Kill the hung Cypress
  // and retry every spec that wrote no report this attempt (the hung one plus any
  // not yet started), along with the ones that finished with failures.
  if (outcome.__stalled) {
    stallRecoveryUntil = Date.now() + 5 * 60000
    killCypressProcesses()
    renameReports()
    const done = specsWithReports(reportSnapshot)
    const unfinished = specs.filter(s => !done.has(path.basename(s)))
    const failedDone = readFailedSpecsFromReports(reportSnapshot)
    console.error(`${unfinished.length} spec(s) did not finish and will be retried:`)
    unfinished.forEach(s => console.error('  -', s))
    const seen = new Set()
    return [...failedDone, ...unfinished].filter(s => {
      const b = path.basename(s)
      if (seen.has(b)) return false
      seen.add(b)
      return true
    })
  }

  // Case (3): cypress.run() never resolved because the
  // afterSpecHandler crash left its internal promise chain dangling. The signal handler caught
  // the unhandled rejection; treat the run as over and read disk. Cypress may still be
  // alive, so kill it first: it must not overlap with the next attempt.
  if (outcome.__cosmetic) {
    console.warn('Bypassing hung cypress.run(); reading per-spec results from disk to determine retries.')
    stallRecoveryUntil = Date.now() + 5 * 60000
    killCypressProcesses()
    renameReports()
    return specsToRetryAfterCrash(specs, reportSnapshot)
  }

  // Case (2): cypress.run() rejected. Cosmetic crash → disk fallback;
  // anything else → real error.
  if (outcome.__error) {
    if (isCosmeticCrash(outcome.__error)) {
      console.warn('cypress.run() rejected with a known post-run rctf/cucumber error:')
      console.warn(`  ${(outcome.__error.message || String(outcome.__error)).split('\n')[0]}`)
      console.warn('Reading per-spec results from disk to determine retries.')
      renameReports()
      return specsToRetryAfterCrash(specs, reportSnapshot)
    }
    throw outcome.__error
  }

  // Case (1): cypress.run() resolved. Either normal results, or
  // {status:'failed'} for a startup/run error.
  const results = outcome.__value
  if (results.status === 'failed') {
    if (isCosmeticCrash(results)) {
      console.warn('Cypress reported a post-run config crash (known rctf/cucumber issue):')
      console.warn(`  ${(results.message || '').split('\n')[0]}`)
      console.warn('Reading per-spec results from disk to determine retries.')
      renameReports()
      return specsToRetryAfterCrash(specs, reportSnapshot)
    }
    console.error('Cypress runner failed to start:', results.message)
    return null
  }

  renameReports()

  return results.runs
    .filter(r => (r.stats && r.stats.failures > 0) || r.error)
    .map(r => r.spec.relative)
}

// Run one attempt in its own Node process and return what runSpecs() returned there.
// A stalled attempt ends with its Cypress processes killed, which leaves stale state
// behind in the process that started them (see killCypressProcesses). Run 50076209040
// retried in the same process, and Cypress died with "Missing X server or $DISPLAY".
// The spec list and the result travel through a temporary JSON file.
function runAttempt(specs, attempt) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rerun-failed-'))
  const attemptFile = path.join(dir, 'attempt.json')
  let exitCode
  try {
    fs.writeFileSync(attemptFile, JSON.stringify({ specs, attempt }))
    const child = spawnSync(
      process.execPath,
      [__filename, ...process.argv.slice(2), '--attempt-file', attemptFile],
      { stdio: 'inherit' },
    )
    if (child.error) throw child.error
    const { failed } = JSON.parse(fs.readFileSync(attemptFile, 'utf8'))
    if (child.status === 0 && failed !== undefined) return failed
    // The attempt ended without a result (an unexpected error, or a stall without a
    // spec list) and has already logged why. Stop with its exit code.
    if (child.signal) console.error(`Attempt ${attempt} was killed by ${child.signal}`)
    exitCode = child.status || 1
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  process.exit(exitCode)
}

// The child side of runAttempt().
async function attemptMain(attemptFile) {
  const { specs, attempt } = JSON.parse(fs.readFileSync(attemptFile, 'utf8'))
  const failed = await runSpecs(specs, attempt)
  fs.writeFileSync(attemptFile, JSON.stringify({ failed }))
  process.exit(0)
}

async function main() {
  let attempt = 1
  if (initialSpec) {
    console.log(`\n=== Attempt ${attempt}: running ${initialSpec.length} spec(s) matching --spec ===`)
  } else {
    console.log(`\n=== Attempt ${attempt}: running all specs ===`)
  }
  let failed = runAttempt(initialSpec, attempt)

  while (failed && failed.length > 0 && attempt < MAX_ATTEMPTS) {
    attempt++
    console.log(`\n=== Attempt ${attempt}: rerunning ${failed.length} failed spec(s) ===`)
    failed.forEach(s => console.log('  -', s))
    failed = runAttempt(failed, attempt)
  }

  // Collapse any duplicate per-spec reports so the merged HTML shows exactly one
  // result per feature file — the final attempt. Without this a spec that failed
  // every attempt can appear multiple times, its partial passing runs reading as
  // green alongside the real failure.
  dedupeReportsByFullFile()

  if (failed === null) {
    console.error('Cypress runner errored — exiting non-zero')
    process.exit(1)
  }

  if (failed.length > 0) {
    console.error(`\n${failed.length} spec(s) still failing after ${attempt} attempt(s):`)
    failed.forEach(s => console.error('  -', s))
    process.exit(1)
  }

  console.log(`\nAll specs passed within ${attempt} attempt(s)`)
  process.exit(0)
}

const entry = cliArgs.attemptFile ? attemptMain(cliArgs.attemptFile) : main()
entry.catch(err => {
  console.error('Unexpected error:', err)
  process.exit(1)
})
