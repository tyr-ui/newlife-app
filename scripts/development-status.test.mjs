import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectStatus, repositories } from './development-status.mjs'
const sha = 'a'.repeat(40), next = 'b'.repeat(40)
function fixture({ main = sha, attempt = 1, status = 'completed', conclusion = 'success', release = 'success', deploy = 'success', fail = '' } = {}) {
  const calls = []
  function get(path) {
    calls.push(path)
    if (fail && path.includes(fail)) throw Error('fixture unavailable')
    const repo = repositories.find(r => path.startsWith('repos/tyr-ui/' + r.name + '/'))
    assert.ok(repo)
    if (path.endsWith('/git/ref/heads/main')) return { object: { sha: main } }
    if (path.includes('/pulls?')) return [{ number: 5, head: { sha: next }, draft: false }]
    if (path.includes('/actions/runs?')) return { workflow_runs: [
      { id: 9, path: 'other.yml', head_sha: main, event: 'push', head_branch: 'main' },
      { id: 10, path: repo.workflow, head_sha: main, event: 'push', head_branch: 'main', run_attempt: attempt, status, conclusion },
    ] }
    if (path.includes('/jobs?')) return { jobs: [{ name: 'auto-hosting-release', conclusion: release,
      steps: [{ name: 'Deploy static Hosting only', conclusion: deploy }] }] }
    throw Error('unexpected request')
  }
  return { get, calls }
}
test('fresh report checks exact main CI and Hosting deployment step for all apps', () => {
  const f = fixture()
  const report = collectStatus(f.get)
  assert.equal(f.calls.length, 12)
  for (const row of report.repositories) {
    assert.equal(row.main, sha)
    assert.equal(row.changed, null)
    assert.deepEqual(row.openPrs, [{ number: 5, head: next, draft: false }])
    assert.equal(row.run.id, 10)
    assert.equal(row.hosting, 'hosting-job-success')
    assert.equal(row.hostingEvidence, 'jobs')
    assert.deepEqual(row.errors, [])
  }
})
test('unchanged successful attempt reuses job evidence, changed SHA or retry rechecks', () => {
  const first = collectStatus(fixture().get)
  const same = fixture(), report = collectStatus(same.get, first)
  assert.equal(same.calls.length, 9)
  assert.ok(report.repositories.every(r => !r.changed && r.hostingEvidence === 'previous-report'))
  for (const options of [{ main: next }, { attempt: 2 }]) {
    const changed = fixture(options)
    assert.ok(collectStatus(changed.get, report).repositories.every(r => r.hostingEvidence === 'jobs'))
    assert.equal(changed.calls.length, 12)
  }
})
test('pending, failed, skipped, and missing deployment never report success', () => {
  const prior = collectStatus(fixture().get)
  for (const [options, expected] of [
    [{ status: 'in_progress', conclusion: null }, 'pending-or-unknown'],
    [{ conclusion: 'cancelled' }, 'ci-not-successful'],
    [{ attempt: 2, release: 'skipped' }, 'not-deployed'],
    [{ attempt: 2, deploy: 'skipped' }, 'unknown'],
    [{ attempt: 2, fail: '/jobs?' }, 'unknown'],
  ]) {
    assert.ok(collectStatus(fixture(options).get, prior).repositories.every(r => r.hosting === expected))
  }
})
test('partial API errors remain explicit and do not discard independent facts', () => {
  const r = collectStatus(fixture({ fail: '/pulls?' }).get)
  assert.ok(r.repositories.every(row => row.openPrs === null && row.main === sha &&
    row.errors.includes('pulls-unavailable') && row.hosting === 'hosting-job-success'))
  const missing = collectStatus(fixture({ fail: '/git/ref/' }).get)
  assert.ok(missing.repositories.every(row => row.main === null && row.run === null &&
    row.hosting === 'unknown' && row.openPrs.length === 1))
})
