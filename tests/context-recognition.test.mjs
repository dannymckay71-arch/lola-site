import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const fixtures=JSON.parse(fs.readFileSync(process.argv[3]||new URL('./context-reference.json',import.meta.url),'utf8'));
const html=fs.readFileSync(process.argv[2]||fileURLToPath(new URL('../index.html',import.meta.url)),'utf8');
const start=html.indexOf('    const contextTenses='),end=html.indexOf('    // Optional Context Review interface',start);
assert.ok(start>0&&end>start);
const sandbox=vm.createContext({console,fixtures});
vm.runInContext('const languages={target:"es"};\n'+html.slice(start,end),sandbox);
const results=vm.runInContext(`fixtures.map((test,i)=>{
  const corpus=contextBuildCorpus([{id:"reference-"+i,title:"Reference fixture",text:test.text}]);
  const matches=test.pattern?contextPatternMatches(corpus,contextPatternCatalog.find(p=>p.id===test.pattern)):contextVerbMatches(corpus,test.form,test.verb,test.tense);
  const valid=matches.every(m=>m.start>=0&&m.end<=m.p.text.length&&m.start<m.end&&test.text.slice(m.p.start,m.p.start+m.p.text.length)===m.p.text);
  return {...test,actual:matches.length>0,valid};
})`,sandbox);
const failures=results.filter(r=>r.actual!==r.expected||!r.valid);
for(const r of failures)console.log('FAIL',r.category,r.verb||r.pattern,r.tense||'',r.form||'',r.expected?'missing':'false positive',r.text);
const positive=results.filter(r=>r.expected),negative=results.filter(r=>!r.expected);
console.log(JSON.stringify({sentences:new Set(results.map(r=>r.text)).size,assertions:results.length,passed:results.length-failures.length,positivePassed:positive.filter(r=>r.actual&&r.valid).length,positiveTotal:positive.length,negativePassed:negative.filter(r=>!r.actual&&r.valid).length,negativeTotal:negative.length}));
if(failures.length)process.exitCode=1;

// Exercise the same source-selection and deduplication invariants as the UI.
// Only the new matcher has occurrence-level recognition.
if(html.includes('function contextResolveVerb(')){
  const checks=vm.runInContext(`(()=>{
    const text="Tengo un traje nuevo y ayer traje un libro.";
    const corpus=contextBuildCorpus([{id:"lesson",title:"Original",text}],[
      {key:"duplicate",term:text},{key:"noun",term:"El traje es azul."}
    ]);
    const matches=contextVerbMatches(corpus,"traje","traer","preterite");
    return {n:matches.length,offset:matches[0]?.start,last:text.lastIndexOf("traje"),
      correctSource:matches[0]?.p.lessonId==="lesson",
      exactPhraseStillAvailable:contextFind(corpus,"traje").length===2,
      distinctCount:contextDistinct(matches).length};
  })()`,sandbox);
  assert.equal(checks.n,1);assert.equal(checks.offset,checks.last);
  assert.ok(checks.correctSource&&checks.exactPhraseStillAvailable);
  assert.equal(checks.distinctCount,1);
  console.log("PASS repeated noun/verb occurrence, exact offsets, source precedence, deduplication and exact search");
}
