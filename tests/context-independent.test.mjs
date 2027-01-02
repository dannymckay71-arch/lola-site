import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.argv[2]||new URL('../index.html',import.meta.url),'utf8');
const cases=JSON.parse(fs.readFileSync(new URL('./context-independent.json',import.meta.url),'utf8'));
const start=html.indexOf('    const contextTenses='),end=html.indexOf('    // Optional Context Review interface',start);
const exStart=html.indexOf('    function contextVerbChoices(corpus)'),exEnd=html.indexOf('    function contextCatalogFor(corpus)',exStart);
assert.ok(start>=0&&end>start&&exStart>end&&exEnd>exStart);
const sandbox=vm.createContext({cases});
vm.runInContext('const languages={target:"es"};const contextEs=()=>true;let state={vocab:{}};\n'+html.slice(start,end)+html.slice(exStart,exEnd),sandbox);
const result=vm.runInContext(`cases.map(r=>{
 const lesson=[{id:"source",title:"Independent review",text:r.sentence}],card=[{key:"card",term:r.sentence}];
 const corpora=[contextBuildCorpus(lesson),contextBuildCorpus([],card),contextBuildCorpus(lesson,card)];
 const actual=(corpus,c)=>{
   if(c.pattern)return contextPatternMatches(corpus,contextPatternCatalog.find(p=>p.id===c.pattern)).length>0;
   if(c.expression)return contextRecognisedExpressions(corpus).has(c.expression);
   if(c.exact)return contextFind(corpus,c.exact).length>0;
   const paradigm=contextConjugate(c.verb);
   if(!paradigm)return false;
   const forms=c.form?[c.form]:c.tense?paradigm[c.tense]||[]:contextUnique(Object.values(paradigm).flat());
   return forms.some(form=>contextVerbMatches(corpus,form,c.verb,c.tense).length>0);
 };
 return {reviewer:r.reviewer,id:r.id,sentence:r.sentence,checks:r.checks.map(c=>({...c,actual:corpora.map(corpus=>actual(corpus,c))}))};
})`,sandbox,{timeout:120000});
const failures=[];
for(const row of result)for(const check of row.checks)if(check.actual.some(a=>a!==check.expected)){failures.push({reviewer:row.reviewer,id:row.id,sentence:row.sentence,...check});}
for(const f of failures)console.log('FAIL',JSON.stringify(f));
for(const reviewer of [...new Set(result.map(r=>r.reviewer))]){
 const rows=result.filter(r=>r.reviewer===reviewer);
 const checks=rows.reduce((n,r)=>n+r.checks.length,0);
 const failed=failures.filter(f=>f.reviewer===reviewer).length;
 console.log(JSON.stringify({reviewer,cases:rows.length,checks,passed:checks-failed,failed,source_modes:3}));
}
if(failures.length)process.exitCode=1;
