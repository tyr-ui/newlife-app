import test from 'node:test'
import assert from 'node:assert/strict'
import { ledgerRedirectIntent } from '../src/ledger-redirect-intent.js'

function createFakeStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  }
}

test('takeIntent: 600000ms境界以内は取得でき、超過・負の経過時間はnullを返す', () => {
  let t = 1_000_000
  const storage = createFakeStorage()
  const intentApi = ledgerRedirectIntent(storage, () => t)

  intentApi.begin('u1')
  t += 600_000
  const exact = intentApi.takeIntent()
  assert.equal(exact?.uid, 'u1')
  assert.equal(intentApi.takeIntent(), null)

  intentApi.begin('u1')
  t += 600_001
  assert.equal(intentApi.takeIntent(), null)

  intentApi.begin('u1')
  t -= 1
  assert.equal(intentApi.takeIntent(), null)
})

test('takeCredential: 120000ms境界以内はtokenを返し、超過・別uid破棄時は例外を投げる', () => {
  let t = 2_000_000
  const storage = createFakeStorage()
  const intentApi = ledgerRedirectIntent(storage, () => t)

  const result = { operationType: 'reauthenticate', user: { uid: 'u1', emailVerified: true } }
  const cred = { providerId: 'google.com', idToken: 'tok-1' }

  intentApi.complete({ uid: 'u1', at: t }, result, cred, 'u1')
  t += 120_000
  assert.equal(intentApi.takeCredential('u1'), 'tok-1')
  assert.throws(() => intentApi.takeCredential('u1'), { code: 'ledger/redirect-invalid' })

  intentApi.complete({ uid: 'u1', at: t }, result, cred, 'u1')
  t += 120_001
  assert.throws(() => intentApi.takeCredential('u1'), { code: 'ledger/redirect-invalid' })

  intentApi.complete({ uid: 'u1', at: t }, result, cred, 'u1')
  intentApi.discardUnless('u2')
  assert.throws(() => intentApi.takeCredential('u1'), { code: 'ledger/redirect-invalid' })
})

test('begin/complete/takeIntent: 不正値や破損JSONを拒否する', () => {
  const storage = createFakeStorage()
  const intentApi = ledgerRedirectIntent(storage, () => 3_000_000)

  assert.throws(() => intentApi.begin(''), { code: 'ledger/redirect-invalid' })
  assert.throws(
    () =>
      intentApi.complete(
        { uid: 'u1', at: 3_000_000 },
        { operationType: 'reauthenticate', user: { uid: 'u1', emailVerified: false } },
        { providerId: 'google.com', idToken: 'tok-1' },
        'u1',
      ),
    { code: 'ledger/redirect-invalid' },
  )

  storage.setItem('newlife-ledger-reauth-v1', '{broken')
  assert.equal(intentApi.takeIntent(), null)
})
