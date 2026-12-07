import test from 'node:test'
import assert from 'node:assert/strict'
import {parseBenchmark,summarizeBenchmark} from './summarize-ocr-benchmark.mjs'

const row=(id,ms,overrides={})=>({id,ms,namesCorrect:true,amountsCorrect:true,candidateAmountsCorrect:true,excludedAmountSuggested:false,unexpectedAmounts:0,pairs:null,...overrides})
const baseline={caseCount:3,engines:[{version:'test',initMs:30,cases:[
 row('a',100),row('b',20,{namesCorrect:false,excludedAmountSuggested:true,unexpectedAmounts:2,pairs:{expected:2,correct:1,wrong:1,predicted:2}}),row('c',50)
]}]}
test('existing CI aggregate and JSON produce the same summary without new OCR',()=>{
 const json=JSON.stringify(baseline)
 const parsed=parseBenchmark('prefix\n2026-12-04 PADDLE_OCR_BENCHMARK '+json+'\nfinished')
 assert.deepEqual(parsed,parseBenchmark(json))
 assert.deepEqual(summarizeBenchmark(parsed),{caseCount:3,complete:true,engines:[{
  version:'test',complete:true,completedCases:3,expectedCases:3,namesCorrect:2,rawAmountsCorrect:3,candidateAmountsCorrect:3,
  excludedAmountCases:1,unexpectedAmounts:2,pairExpected:2,pairCorrect:1,pairWrong:1,pairPredicted:2,p50Ms:50,p95Ms:100,initMs:30,
  observedResponseBodyBytes:null,observedExternalResponseBodyBytes:null
 }]})
})
test('incomplete and failed runs stay incomplete, never zero-filled',()=>{
 const partial=summarizeBenchmark({caseCount:3,engines:[{version:'partial',error:'failure',cases:[row('a',10)]},{version:'empty',cases:[]}]})
 assert.equal(partial.complete,false)
 assert.equal(partial.engines[0].completedCases,1)
 assert.equal(partial.engines[0].expectedCases,3)
 assert.equal(partial.engines[1].p95Ms,null)
 assert.equal(partial.engines[1].initMs,null)
})
test('different fixture sets, duplicate records and invalid timings are rejected',()=>{
 assert.throws(()=>parseBenchmark('PADDLE_OCR_BENCHMARK {}\nPADDLE_OCR_BENCHMARK {}'),/Multiple/)
 assert.throws(()=>summarizeBenchmark({...baseline,engines:[...baseline.engines,{version:'other',cases:[row('x',10),row('b',20),row('c',30)]}]}),/Different fixture/)
 assert.throws(()=>summarizeBenchmark({caseCount:2,engines:[{version:'x',cases:[row('a',10),row('a',20)]}]}),/duplicate/)
 assert.throws(()=>summarizeBenchmark({caseCount:1,engines:[{version:'x',cases:[row('a',-1)]}]}),/Invalid/)
})

test('complete engine comparisons require the same expected pair counts per fixture',()=>{
 const comparison=cases=>summarizeBenchmark({...baseline,engines:[...baseline.engines,{version:'other',cases}]})
 const [first,second,third]=baseline.engines[0].cases
 assert.equal(comparison([third,second,first]).complete,true)
 assert.throws(()=>comparison([first,{...second,pairs:{...second.pairs,expected:3}},third]),/Different expected pair counts/)
 assert.throws(()=>comparison([first,{...second,pairs:null},third]),/Different expected pair counts/)
})
