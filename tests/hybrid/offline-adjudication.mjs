/** Offline replay of ChatGPT-authored contextual decisions on the already-known
 * development queue. No API call, no independent benchmark, no UI changes.
 * The quote adapter finds exact offsets, and the strict gate validates them.
 */
import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
if(!globalThis.crypto)Object.defineProperty(globalThis,"crypto",{value:webcrypto});
import {createSentenceAnalysis} from "../../hybrid/sentence-analysis.mjs";
import {spanishUniMorphLabel} from "../../hybrid/unimorph-tags.mjs";
import {buildCandidateReview,fromCodePointOffsets,buildQuotedAdjudicationRequest,materializeQuotedDecision,buildDisputedTasks,separateAdjudicationConflicts} from "../../hybrid/candidate-validator.mjs";
const html=fs.readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const evidence=JSON.parse(fs.readFileSync(new URL("./fresh-evidence.json",import.meta.url),"utf8"));
const additional=JSON.parse(fs.readFileSync(new URL("./unimorph-evidence.json",import.meta.url),"utf8")).candidates;
const start=html.indexOf("    const contextTenses="),end=html.indexOf("    // Optional Context Review interface",start);
assert.ok(start>0&&end>start);
const box=vm.createContext({});
vm.runInContext('const languages={target:"es"};\n'+html.slice(start,end)+`
contextBuildClitics();
globalThis.forms=(surface,lemma)=>[...(contextVerbIndex().get(contextNorm(surface))||[]),...(contextCliticIndex.get(contextNorm(surface))||[])].filter(x=>x.verb===lemma&&x.tense!=="nonfinite").map(x=>x.tense);
globalThis.ambiguous=surface=>contextLexicalAmbiguities.has(contextNorm(surface));
`,box);
const norm=s=>s.normalize("NFC").toLocaleLowerCase("es");
const legalForms=(surface,lemma)=>[...new Set([...box.forms(surface,lemma),...additional.filter(x=>norm(x.surface)===norm(surface)&&norm(x.lemma)===norm(lemma)).flatMap(x=>x.features.map(spanishUniMorphLabel).filter(Boolean))])];
const adapter={legalForms,lexicallyAmbiguous:box.ambiguous};
const decision=(morph,reason,quote)=>({decision:"accept",morph,reason,quote});
const abstain={decision:"abstain",morph:null,reason:"insufficient-context",quote:null};
// These judgments were authored by the current ChatGPT assistant after the
// earlier benchmark was exposed; they are illustrative rather than blind.
const judgments=new Map([
 ["molesta",decision("present","syntactic-role","Me molesta que dejen")],
 ["suele",decision("present","clause-relationship","donde suele poner")],
 ["llegamos",decision("preterite","clause-relationship","empezó a nevar")],
 ["queda",decision("present","syntactic-role","dónde queda la farmacia")],
 ["tomamos",decision("present","clause-relationship","Si querés, tomamos")],
 ["caminamos",abstain],
 ["apunta",decision("present","clause-relationship","La camarera trae la carta y apunta")],
 ["pesa",decision("present","syntactic-role","La carga del camión pesa")],
 ["aceptamos",decision("preterite","clause-relationship","nos ofreció ayuda y aceptamos enseguida")],
 ["pasa",decision("present","syntactic-role","El camino pasa")],
 ["cuesta",decision("present","syntactic-role","La entrada al parque cuesta")],
 ["preocupes",abstain],
 ["encontramos",decision("preterite","clause-relationship","porque habíamos anotado mal la dirección")],
 ["alegra",decision("present","syntactic-role","Me alegra que hayan llegado")],
]);
const versions={schema:"1",nlp:"probe-fixture",rules:"stage1",prompt:"1",model:"builder-authored-replay",lexicon:"unimorph-fixture"};
let batches=0,shadowAccepted=0,shadowDeferred=0,cached=0;
const pipeline=createSentenceAnalysis({adjudicateBatch:async({requests})=>{
  batches++;
  return requests.map(r=>({id:r.input.focus.id,...(r.input.reasons.some(x=>x==="baseline-conflict"||x==="one-source")?abstain:judgments.get(r.input.focus.surface)??abstain)}));
}});
const stats={queue:0,accepted:0,abstained:0,rejected:0,scored:0,correct:0,incorrect:0,provisional:0,disputeTasks:0,baselineConflictTasks:0,oneSourceTasks:0};
for(const row of evidence.rows){
  const text=row.sentence;
  const review=buildCandidateReview({text,baseline:row.baseline,first:row.spacy.map(p=>fromCodePointOffsets(text,p)),second:row.stanza.map(p=>fromCodePointOffsets(text,p)),...adapter});
  const disputed=buildDisputedTasks(review,adapter);
  stats.disputeTasks+=disputed.length;
  stats.baselineConflictTasks+=disputed.filter(x=>x.scope==="baseline-conflict").length;
  stats.oneSourceTasks+=disputed.filter(x=>x.scope==="one-source").length;
  for(const item of review.provisional)stats.provisional++;
  const verified=[];
  for(const item of review.queue){
    const request=buildQuotedAdjudicationRequest(text,item);
    if(process.argv.includes("--requests"))console.log(JSON.stringify(request));
    stats.queue++;
    const judgment=judgments.get(item.surface);
    assert.ok(judgment,"missing authored judgment");
    const response={id:item.id,...judgment};
    const result=materializeQuotedDecision(text,item,response);
    verified.push(result);
    const gold=row.gold.find(g=>g.lemma===item.lemma&&g.surface===item.surface);
    if(gold?.morph)stats.scored++;
    if(result.status==="adjudicated-candidate"){
      stats.accepted++;
      if(gold?.morph&&result.morph===gold.morph)stats.correct++;
      else if(gold?.morph)stats.incorrect++;
    }else if(result.status==="rejected-candidate")stats.rejected++;
    else stats.abstained++;
    if(!process.argv.includes("--requests"))console.log(JSON.stringify({text,focus:item.surface,allowed:item.allowedMorphs,decision:result,expected:gold?.morph??null}));
  }
  assert.equal(separateAdjudicationConflicts(review.queue,verified).conflicts.length,0);
  const input={text,accountId:"synthetic-offline-replay",sourceId:"fixture-"+evidence.rows.indexOf(row),versions,baseline:row.baseline,first:row.spacy.map(p=>fromCodePointOffsets(text,p)),second:row.stanza.map(p=>fromCodePointOffsets(text,p)),...adapter};
  const shadow=await pipeline.analyze(input);
  assert.equal(shadow.baseline.length,review.baseline.length);
  assert.equal(shadow.mode,"shadow");
  assert.ok(["analysed","no-eligible-tasks"].includes(shadow.status),JSON.stringify({text,status:shadow.status}));
  shadowAccepted+=shadow.adjudicated.length;
  shadowDeferred+=shadow.deferred;
  const repeat=await pipeline.analyze(input);
  if(shadow.status==="analysed"){assert.equal(repeat.status,"cached");cached++;}
  else assert.equal(repeat.status,shadow.status);

}
assert.equal(stats.queue,14);
assert.equal(stats.accepted,12);
assert.equal(stats.abstained,2);
assert.equal(stats.correct,12);
assert.equal(stats.incorrect,0);
assert.equal(shadowAccepted,12);
assert.equal(batches,cached);
console.log("SHADOW REPLAY",JSON.stringify({rows:evidence.rows.length,batches,cached,shadowAccepted,shadowDeferred}));
console.log("SUMMARY",JSON.stringify(stats));
