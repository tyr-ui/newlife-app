import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collectStatus, parseStatusArgs, repositories } from './development-status.mjs'
const sha = 'a'.repeat(40), next = 'b'.repeat(40)
function fixture({ main = sha, attempt = 1, status = 'completed', conclusion = 'success', release = 'success', deploy = 'success', fail = '', active = false, prBase = sha, prRunBase = sha, prStatus = 'completed', prConclusion = 'failure' } = {}) {
  const calls = []
  function get(path) {
    calls.push(path)
    if (fail && path.includes(fail)) throw Error('fixture unavailable')
    const repo = repositories.find(r => path.startsWith('repos/tyr-ui/' + r.name + '/'))
    assert.ok(repo)
    if (path.endsWith('/git/ref/heads/main')) return { object: { sha: main } }
    if (path.includes('/pulls?')) return active ? [{ number: 5, head: { sha: next }, base: { ref: 'main', sha: prBase }, draft: false }] : []
    if (path.includes('/compare/')) return { status: 'ahead', total_commits: 2, files: [{ filename: 'src/example.js', status: 'modified' }] }
    if (path.includes('/actions/runs?event=pull_request')) return { workflow_runs: [
      { id: 11, path: repo.workflow, event: 'pull_request', head_sha: next, run_attempt: 1, status: prStatus, conclusion: prConclusion,
        pull_requests: [{ number: 5, head: { sha: next }, base: { sha: prRunBase } }] },
      { id: 12, path: 'other.yml', event: 'pull_request', head_sha: next, run_attempt: 1, status: 'completed', conclusion: 'success', pull_requests: [{ number: 5, head: { sha: next }, base: { sha: prBase } }] },
    ] }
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
    assert.deepEqual(row.openPrs, [])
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
    assert.equal(changed.calls.length, options.main ? 15 : 12)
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
    row.hosting === 'unknown' && row.openPrs.length === 0))
})

test('changed main fetches bounded comparison; unchanged main does not', () => {
  const prior = collectStatus(fixture().get)
  const changed = fixture({ main: next })
  const report = collectStatus(changed.get, prior)
  assert.equal(changed.calls.filter(path => path.includes('/compare/')).length, 3)
  for (const row of report.repositories) assert.deepEqual(row.diff, { from: sha, to: next, status: 'ahead', commits: 2,
    files: [{ path: 'src/example.js', status: 'modified' }], filesMayBeTruncated: false })
  const same = fixture({ main: next })
  assert.ok(collectStatus(same.get, report).repositories.every(row => row.diff === null))
  assert.equal(same.calls.length, 9)
  const failed = collectStatus(fixture({ main: next, fail: '/compare/' }).get, prior)
  assert.ok(failed.repositories.every(row => row.diff === null && row.errors.includes('diff-unavailable') && row.run.id === 10))
})
test('PR checks require exact head, base, PR number and workflow', () => {
  const f = fixture({ active: true })
  const report = collectStatus(f.get)
  assert.equal(f.calls.length, 15)
  assert.ok(report.repositories.every(row => row.openPrs[0].ci.conclusion === 'failure'))
  const rerun = fixture({ active: true, prStatus: 'in_progress', prConclusion: null })
  assert.ok(collectStatus(rerun.get, report).repositories.every(row => row.openPrs[0].ci.status === 'in_progress'))
  assert.ok(collectStatus(fixture({ active: true, prBase: next }).get).repositories.every(row => row.openPrs[0].ci === null))
  assert.ok(collectStatus(fixture({ active: true, fail: '/actions/runs?event=pull_request' }).get).repositories.every(row => row.openPrs[0].ci === null && row.errors.includes('pr-ci-unavailable')))
})

test('a single active head avoids fetching 100 unrelated run records', () => {
  const f = fixture({ active: true })
  let prQueries=0, transferred=0
  const report=collectStatus(path => {
    const res=f.get(path)
    if(!path.includes('/actions/runs?event=pull_request'))return res
    prQueries++
    const runs=path.includes('&head_sha='+next+'&')?res.workflow_runs:
      Array.from({length:100},(_,i)=>({id:100+i,path:'unrelated.yml',head_sha:sha}))
    transferred+=runs.length
    return {workflow_runs:runs}
  })
  assert.equal(prQueries,3)
  assert.equal(transferred,6)
  assert.ok(report.repositories.every(row=>row.openPrs[0].ci?.id===11))
})

test('multiple distinct active heads use one bounded PR-check request, not one per PR', () => {
  const f=fixture({active:true})
  const report=collectStatus(path=>{
    const res=f.get(path)
    if(path.includes('/pulls?'))return [...res,{number:6,head:{sha:'c'.repeat(40)},base:{ref:'main',sha},draft:false}]
    return res
  })
  const requests=f.calls.filter(path=>path.includes('/actions/runs?event=pull_request'))
  assert.equal(requests.length,3)
  assert.ok(requests.every(path=>!path.includes('head_sha=')))
  assert.ok(report.repositories.every(row=>row.openPrs[0].ci?.id===11&&row.openPrs[1].ci===null))
})

test('retain previously verified Hosting when the new main is not deployed', () => {
  const first=collectStatus(fixture().get)
  const f=fixture({main:next,attempt:2,conclusion:'failure'})
  const failed=collectStatus(f.get,first)
  assert.ok(failed.repositories.every(row=>row.main===next && row.hosting==='ci-not-successful'))
  for(const row of failed.repositories)assert.deepEqual(row.lastVerifiedHosting,{sha,runId:10,attempt:1})
  const skipped=collectStatus(fixture({main:next,attempt:3,release:'skipped'}).get,failed)
  assert.ok(skipped.repositories.every(row=>row.hosting==='not-deployed'&&row.lastVerifiedHosting.sha===sha))
  const deployed=collectStatus(fixture({main:next,attempt:4}).get,skipped)
  for(const row of deployed.repositories)assert.deepEqual(row.lastVerifiedHosting,{sha:next,runId:10,attempt:4})
})

test('invalid history is never promoted to a main or hosting success', () => {
  const prior={schemaVersion:1,repositories:repositories.map(({name})=>({
    repository:name,lastVerifiedHosting:{sha:'wrong',runId:10,attempt:1}
  }))}
  const report=collectStatus(fixture({status:'in_progress',conclusion:null}).get,prior)
  assert.ok(report.repositories.every(row=>row.lastVerifiedHosting===null&&row.hosting==='pending-or-unknown'))
})

test('GET試行数と例外数を既存照会のまま測定する',()=>{
 const f=fixture(),first=collectStatus(f.get)
 assert.equal(f.calls.length,12)
 assert.ok(first.repositories.every(r=>r.requests.attempted===4&&r.requests.failed===0))
 const same=fixture(),report=collectStatus(same.get,first)
 assert.equal(same.calls.length,9)
 assert.ok(report.repositories.every(r=>r.requests.attempted===3&&r.requests.failed===0))
 const broken=fixture({fail:'/pulls?'}),partial=collectStatus(broken.get,first)
 assert.equal(partial.repositories.reduce((n,r)=>n+r.requests.attempted,0),broken.calls.length)
 assert.ok(partial.repositories.every(r=>r.requests.failed===1&&r.errors.includes('pulls-unavailable')))
})

test('明示した対象のみにGitHub GETを限定し、選外の前回結果は引き継がない', () => {
  const original = fixture(), prior = collectStatus(original.get)
  const f = fixture()
  const opts = parseStatusArgs(['--repo', 'MealLife', '--previous', 'old.json', '--repo', 'newlife-app', '--repo', 'MealLife'])
  const report = collectStatus(f.get, prior, opts.names)
  assert.equal(opts.previous, 'old.json')
  assert.deepEqual(report.repositories.map(r => r.repository), ['newlife-app', 'MealLife'])
  assert.equal(f.calls.length, 6)
  assert.ok(f.calls.every(path => /^repos\/tyr-ui\/(newlife-app|MealLife)\//.test(path)))
  assert.ok(report.repositories.every(r => r.hostingEvidence === 'previous-report'))
  assert.deepEqual(parseStatusArgs([]), { previous: null, names: undefined })
  assert.deepEqual(parseStatusArgs(['--previous','old.json']), {previous:'old.json',names:undefined})
})

test('無効・欠損の対象指定では既定の全リポジトリへ切り替えず、GET前に停止する', () => {
  for (const args of [['--repo'], ['--repo',''], ['--repo','tyr-ui/MealLife'], ['--repo','../MealLife'], ['--repo','newlife-app','--repos','MealLife'], ['--previous','a.json','--previous','b.json']]) {
    assert.throws(() => parseStatusArgs(args))
  }
  const f = fixture()
  for (const names of [[], ['newlife-app','unknown'], 'MealLife', null]) assert.throws(() => collectStatus(f.get, null, names))
  assert.equal(f.calls.length, 0)
})
