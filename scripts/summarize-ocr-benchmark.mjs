// Read an existing synthetic OCR benchmark log or JSON; no network or OCR calls.
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const marker='PADDLE_OCR_BENCHMARK '
export function parseBenchmark(input){
 const records=input.split(/\r?\n/).filter(line=>line.includes(marker))
 if(records.length>1)throw Error('Multiple aggregate records: use one benchmark run at a time')
 return JSON.parse(records.length?records[0].slice(records[0].indexOf(marker)+marker.length):input)
}
const count=(cases,key)=>cases.filter(c=>c[key]===true).length
const sum=(cases,key)=>cases.reduce((n,c)=>n+c[key],0)
const nonnegative=n=>Number.isFinite(n)&&n>=0
const integer=n=>Number.isSafeInteger(n)&&n>=0
const quantile=(sorted,p)=>sorted.length?sorted[Math.ceil(sorted.length*p)-1]:null
export function summarizeBenchmark(result){
 if(!Number.isSafeInteger(result?.caseCount)||result.caseCount<1||!Array.isArray(result.engines)||!result.engines.length)throw Error('Invalid benchmark shape')
 const versions=new Set()
 let reference=null
 const engines=result.engines.map(engine=>{
  if(typeof engine.version!=='string'||!engine.version||versions.has(engine.version)||!Array.isArray(engine.cases))throw Error('Invalid or duplicate engine')
  versions.add(engine.version)
  const cases=engine.cases,ids=new Set()
  for(const c of cases){
   if(typeof c.id!=='string'||!c.id||ids.has(c.id)||!nonnegative(c.ms)||!['namesCorrect','amountsCorrect','candidateAmountsCorrect','excludedAmountSuggested'].every(k=>typeof c[k]==='boolean')||!integer(c.unexpectedAmounts))throw Error('Invalid or duplicate fixture result')
   ids.add(c.id)
   if(c.pairs!==null&&c.pairs!==undefined){
    const p=c.pairs
    if(!['expected','correct','wrong','predicted'].every(k=>integer(p[k]))||p.correct>p.expected||p.correct>p.predicted||p.wrong>p.predicted)throw Error('Invalid pair result')
   }
  }
  if(cases.length>result.caseCount)throw Error('Unexpected fixture count')
  const complete=!engine.error&&cases.length===result.caseCount
  if(complete){
   const expectedPairs=new Map(cases.map(c=>[c.id,c.pairs?.expected??null]))
   if(reference){
    for(const [id,expected] of expectedPairs){
     if(!reference.has(id))throw Error('Different fixture sets: comparison rejected')
     if(reference.get(id)!==expected)throw Error('Different expected pair counts: comparison rejected')
    }
   }
   reference??=expectedPairs
  }
  const times=cases.map(c=>c.ms).sort((a,b)=>a-b)
  const pairs=cases.flatMap(c=>c.pairs?[c.pairs]:[])
  return {version:engine.version,complete,completedCases:cases.length,expectedCases:result.caseCount,
   namesCorrect:count(cases,'namesCorrect'),rawAmountsCorrect:count(cases,'amountsCorrect'),
   candidateAmountsCorrect:count(cases,'candidateAmountsCorrect'),excludedAmountCases:count(cases,'excludedAmountSuggested'),
   unexpectedAmounts:sum(cases,'unexpectedAmounts'),pairExpected:sum(pairs,'expected'),
   pairCorrect:sum(pairs,'correct'),pairWrong:sum(pairs,'wrong'),pairPredicted:sum(pairs,'predicted'),
   p50Ms:quantile(times,.5),p95Ms:quantile(times,.95),initMs:nonnegative(engine.initMs)?engine.initMs:null,
   observedResponseBodyBytes:nonnegative(engine.network?.totalResponseBodyBytes)?engine.network.totalResponseBodyBytes:null,
   observedExternalResponseBodyBytes:nonnegative(engine.network?.externalResponseBodyBytes)?engine.network.externalResponseBodyBytes:null}
 })
 return {caseCount:result.caseCount,complete:engines.every(e=>e.complete),engines}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.length!==3)throw Error('Usage: node scripts/summarize-ocr-benchmark.mjs <log-or-json>')
 const summary=summarizeBenchmark(parseBenchmark(readFileSync(process.argv[2],'utf8')))
 console.log(JSON.stringify(summary,null,2))
 if(!summary.complete)process.exitCode=1
}
