// Read-only development report for the three living apps. No deployment approval.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

export const repositories = Object.freeze([
  { name: 'newlife-app', workflow: '.github/workflows/verify.yml' },
  { name: 'MealLife', workflow: '.github/workflows/ci.yml' },
  { name: 'futari-kakeibo', workflow: '.github/workflows/verify.yml' },
])
const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)
const validId = value => Number.isSafeInteger(value) && value > 0

// Never pass arbitrary shell commands, credentials, or non-GET requests.
export function githubGet(path) {
  return JSON.parse(execFileSync('gh', ['api', '--method', 'GET', path], {
    encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }))
}

function releaseState(run, jobs) {
  if (!run || run.status !== 'completed') return 'pending-or-unknown'
  if (run.conclusion !== 'success') return 'ci-not-successful'
  const release = jobs.find(job => job.name === 'auto-hosting-release')
  if (release?.conclusion === 'skipped') return 'not-deployed'
  if (release?.conclusion !== 'success') return 'unknown'
  const deploy = release.steps?.find(step => step.name === 'Deploy static Hosting only')
  return deploy?.conclusion === 'success' ? 'hosting-job-success' : 'unknown'
}

function summarizeRun(run) {
  if (!validId(run.id) || !validId(run.run_attempt)) throw Error('invalid run identity')
  return { id: run.id, attempt: run.run_attempt, status: run.status, conclusion: run.conclusion }
}

// Historical report evidence only. Never change the verdict for current main.
function reportedHosting(row) {
  const valid = value => value && validSha(value.sha) && validId(value.runId) && validId(value.attempt)
  if (row?.hosting === 'hosting-job-success' && ['jobs', 'previous-report'].includes(row.hostingEvidence) &&
      row.run?.status === 'completed' && row.run.conclusion === 'success') {
    const current = { sha: row.main, runId: row.run.id, attempt: row.run.attempt }
    if (valid(current)) return current
  }
  const previous = row?.lastVerifiedHosting
  return valid(previous) ? { sha: previous.sha, runId: previous.runId, attempt: previous.attempt } : null
}

function prChecks(get, root, workflow, pulls, report) {
  const active = pulls.filter(p => !p.draft && p.base?.ref === 'main' && validSha(p.head?.sha) && validSha(p.base?.sha))
  if (!active.length) return
  try {
    // Keep one request per repository. When these PRs share one exact head,
    // filter at GitHub so older relevant checks aren't displaced by other runs.
    const heads = new Set(active.map(pr => pr.head.sha))
    const headFilter = heads.size === 1 ? '&head_sha=' + active[0].head.sha : ''
    const runs = get(root + '/actions/runs?event=pull_request' + headFilter + '&per_page=100')?.workflow_runs
    if (!Array.isArray(runs)) throw Error('invalid PR runs')
    report.prChecksMayBeTruncated = runs.length === 100
    for (const pr of active) {
      const match = runs.find(run => run.path === workflow && run.event === 'pull_request' &&
        run.head_sha === pr.head.sha && run.pull_requests?.some(p =>
          p.number === pr.number && p.head?.sha === pr.head.sha && p.base?.sha === pr.base.sha))
      if (match) report.openPrs.find(p => p.number === pr.number).ci = summarizeRun(match)
    }
  } catch { report.errors.push('pr-ci-unavailable') }
}

function collectDiff(get, root, prior, report) {
  if (!report.changed || !validSha(prior?.main)) return
  try {
    const comparison = get(root + '/compare/' + prior.main + '...' + report.main + '?per_page=1')
    if (!Array.isArray(comparison?.files) || !Number.isSafeInteger(comparison.total_commits) ||
        !['ahead', 'behind', 'diverged', 'identical'].includes(comparison.status)) throw Error('invalid comparison')
    report.diff = { from: prior.main, to: report.main, status: comparison.status,
      commits: comparison.total_commits, files: comparison.files.slice(0, 20).map(f => ({ path: f.filename, status: f.status })),
      filesMayBeTruncated: comparison.files.length > 20 }
  } catch { report.errors.push('diff-unavailable') }
}

function selectedRepositories(names) {
  if (names === undefined) return repositories
  if (!Array.isArray(names) || names.length === 0 ||
      names.some(name => !repositories.some(repo => repo.name === name))) throw Error('Unknown repository selection')
  const chosen = new Set(names)
  return repositories.filter(repo => chosen.has(repo.name))
}

export function parseStatusArgs(args) {
  let previous = null
  const selected = []
  for (let i = 0; i < args.length; i += 2) {
    const [flag, value] = [args[i], args[i + 1]]
    if (typeof value !== 'string' || !value.trim() || value.startsWith('--')) throw Error('Missing argument')
    if (flag === '--previous' && previous === null) previous = value
    else if (flag === '--repo') selected.push(value)
    else throw Error('Unknown or repeated option')
  }
  const names = selected.length ? selected : undefined
  selectedRepositories(names)
  return { previous, names }
}

export function collectStatus(get = githubGet, previous = null, names = undefined) {
  return {
    schemaVersion: 1,
    checkedAt: new Date().toISOString(),
    repositories: selectedRepositories(names).map(({ name, workflow }) => {
      const root = 'repos/tyr-ui/' + name
      const report = { repository: name, main: null, changed: null, openPrs: null,
        prListMayBeTruncated: false, prChecksMayBeTruncated: false, diff: null, run: null, hosting: 'unknown', hostingEvidence: 'none', requests: { attempted: 0, failed: 0 }, errors: [] }
      const request = path => {
        report.requests.attempted++
        try { return get(path) } catch (error) { report.requests.failed++; throw error }
      }
      const prior = previous?.schemaVersion === 1 && Array.isArray(previous.repositories)
        ? previous.repositories.find(row => row?.repository === name) : null
      report.lastVerifiedHosting = reportedHosting(prior)
      try {
        const sha = request(root + '/git/ref/heads/main')?.object?.sha
        if (!validSha(sha)) throw Error('invalid main SHA')
        report.main = sha
        report.changed = validSha(prior?.main) ? prior.main !== sha : null
      } catch { report.errors.push('main-unavailable') }
      try {
        const pulls = request(root + '/pulls?state=open&per_page=100')
        if (!Array.isArray(pulls)) throw Error('invalid PR list')
        report.openPrs = pulls.map(p => ({ number: p.number, head: p.head?.sha, draft: Boolean(p.draft), ci: null }))
        report.prListMayBeTruncated = pulls.length === 100
        prChecks(request, root, workflow, pulls, report)
      } catch { report.errors.push('pulls-unavailable') }
      if (!report.main) return report
      collectDiff(request, root, prior, report)
      try {
        const runs = request(root + '/actions/runs?head_sha=' + report.main + '&event=push&per_page=100')?.workflow_runs
        if (!Array.isArray(runs)) throw Error('invalid runs')
        const run = runs.find(r => r.path === workflow && r.head_sha === report.main && r.event === 'push' && r.head_branch === 'main')
        if (!run) return report
        report.run = summarizeRun(run)
        // Reuse positive evidence only for the identical successful attempt; this is
        // explicitly a report cache, never a proof of authorization or current site contents.
        if (run.status === 'completed' && run.conclusion === 'success' &&
            prior?.main === report.main && prior.run?.id === run.id &&
            prior.run?.attempt === run.run_attempt && prior.run?.status === 'completed' &&
            prior.run?.conclusion === 'success' && prior.hosting === 'hosting-job-success' &&
            ['jobs', 'previous-report'].includes(prior.hostingEvidence)) {
          report.hosting = prior.hosting
          report.hostingEvidence = 'previous-report'
          report.lastVerifiedHosting = reportedHosting(report)
          return report
        }
        if (run.status !== 'completed' || run.conclusion !== 'success') {
          report.hosting = releaseState(run, [])
          return report
        }
        const jobs = request(root + '/actions/runs/' + run.id + '/attempts/' + run.run_attempt + '/jobs?per_page=100')?.jobs
        if (!Array.isArray(jobs)) throw Error('invalid jobs')
        report.hosting = releaseState(run, jobs)
        report.hostingEvidence = 'jobs'
        if(report.hosting === 'hosting-job-success')report.lastVerifiedHosting=reportedHosting(report)
      } catch { report.errors.push('ci-or-jobs-unavailable') }
      return report
    }),
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let options
  try {
    options = parseStatusArgs(process.argv.slice(2))
  } catch {
    console.error('Usage: node scripts/development-status.mjs [--previous previous.json] [--repo <name>]...')
    process.exitCode = 2
  }
  if (options) {
    try {
      const prior = options.previous ? JSON.parse(readFileSync(options.previous, 'utf8')) : null
      const report = collectStatus(githubGet, prior, options.names)
      console.log(JSON.stringify(report, null, 2))
      if (report.repositories.some(row => row.errors.length)) process.exitCode = 1
    } catch {
      console.error('Could not read previous report or collect development status.')
      process.exitCode = 1
    }
  }
}
