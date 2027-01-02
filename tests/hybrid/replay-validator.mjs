import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import {spanishUniMorphLabel} from "../../hybrid/unimorph-tags.mjs";
import {buildCandidateReview,fromCodePointOffsets} from "../../hybrid/candidate-validator.mjs";
const html=fs.readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const data=JSON.parse(fs.readFileSync(new URL("./fresh-evidence.json",import.meta.url),"utf8"));
const start=html.indexOf("    const contextTenses="),end=html.indexOf("    // Optional Context Review interface",start);
assert.ok(start>0&&end>start);
const box=vm.createContext({});
vm.runInContext('const languages={target:"es"};\n'+html.slice(start,end)+`
contextBuildClitics();
globalThis.legalForms=(surface,lemma)=>[...(contextVerbIndex().get(contextNorm(surface))||[]),...(contextCliticIndex.get(contextNorm(surface))||[])].filter(x=>x.verb===lemma&&x.tense!=="nonfinite").map(x=>x.tense);
globalThis.lexicallyAmbiguous=surface=>contextLexicalAmbiguities.has(contextNorm(surface));
`,box);
const extra=process.argv.includes("--unimorph")?JSON.parse(fs.readFileSync(new URL("./unimorph-evidence.json",import.meta.url),"utf8")).candidates:[];
const norm=s=>s.normalize("NFC").toLocaleLowerCase("es");
const extraForms=(surface,lemma)=>extra.filter(p=>norm(p.surface)===norm(surface)&&norm(p.lemma)===norm(lemma)).flatMap(p=>p.features.map(spanishUniMorphLabel).filter(Boolean));
const combinedForms=(surface,lemma)=>[...new Set([...box.legalForms(surface,lemma),...extraForms(surface,lemma)])];
const stats={mode:extra.length?"unimorph+stage1":"stage1-only",rows:data.rows.length,modelConsensusCandidates:0,provisional:0,queued:0,baselineConflicts:0,singleSource:0,provisionalCorrectLemma:0,provisionalCorrectMorph:0,provisionalWrongMorph:0,provisionalUnscored:0,queuedWrongAgreement:0,queueReasons:{}};
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
const cases=[];
for(const row of data.rows){
  const {sentence:text}=row;
  const result=buildCandidateReview({text,baseline:row.baseline,first:row.spacy.map(p=>fromCodePointOffsets(text,p)),second:row.stanza.map(p=>fromCodePointOffsets(text,p)),legalForms:combinedForms,lexicallyAmbiguous:box.lexicallyAmbiguous});
  const getGold=p=>row.gold.map(g=>({...g,...fromCodePointOffsets(text,g)})).find(g=>g.lemma===p.lemma&&overlap(g,p));
  stats.modelConsensusCandidates+=result.provisional.length+result.queue.length;
  stats.provisional+=result.provisional.length;stats.queued+=result.queue.length;stats.baselineConflicts+=result.baselineConflicts.length;stats.singleSource+=result.singleSource.length;
  for(const p of result.provisional){
    const g=getGold(p);
    if(g)stats.provisionalCorrectLemma++;
    if(!g||g.morph&&p.proposedMorph!==g.morph)stats.provisionalWrongMorph++;
    else if(g.morph===p.proposedMorph)stats.provisionalCorrectMorph++;
    else stats.provisionalUnscored++;
  }
  for(const p of result.queue){
    const g=getGold(p);
    if(g?.morph&&p.proposedMorph&&p.proposedMorph!==g.morph)stats.queuedWrongAgreement++;
    for(const reason of p.reasons)stats.queueReasons[reason]=(stats.queueReasons[reason]||0)+1;
    cases.push({text,surface:p.surface,lemma:p.lemma,proposed:p.proposedMorph,allowed:p.allowedMorphs,reasons:p.reasons,expected:g?.morph??null});
  }
}
assert.equal(stats.modelConsensusCandidates,16);
assert.equal(stats.queuedWrongAgreement,3);
assert.equal(stats.provisionalWrongMorph,0);
if(extra.length){assert.equal(stats.queueReasons["unknown-form"]||0,0);assert.equal(stats.provisional,2);}
console.log(JSON.stringify(stats,null,2));
for(const c of cases)console.log(JSON.stringify(c));
