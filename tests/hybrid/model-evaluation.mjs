// Freeze focus labels before running the model. Expected answers are never
// included in its prompts. All examples are synthetic, not learner data.
import fs from "node:fs";
import assert from "node:assert/strict";
import {buildQuotedAdjudicationRequest, materializeQuotedDecision} from "../../hybrid/candidate-validator.mjs";
const cases=JSON.parse(fs.readFileSync(new URL("./model-holdout.json",import.meta.url),"utf8"));
const items=cases.map(c=>{
  const start=c.sentence.indexOf(c.surface);
  assert.ok(start>=0&&c.sentence.indexOf(c.surface,start+1)===-1,c.id);
  return {...c,start,end:start+c.surface.length,reasons:c.allowedMorphs.length>1?["shared-form","lexical-ambiguity"]:["lexical-ambiguity"]};
});
if(process.argv[2]==="requests"){
  console.log(JSON.stringify(items.map(c=>buildQuotedAdjudicationRequest(c.sentence,c)),null,2));
}else if(process.argv[2]==="score"){
  const raw=JSON.parse(fs.readFileSync(process.argv[3],"utf8"));
  assert.equal(raw.length,items.length);
  assert.equal(new Set(raw.map(r=>r.id)).size,items.length);
  const stats={total:items.length,correct:0,invalid:0,wrongAccept:0,incorrectReject:0,unresolved:0,correctAbstain:0};
  for(const c of items){
    const r=raw.find(x=>x.id===c.id);
    let response=null;
    try{response=JSON.parse(r.output)}catch{}
    const d=materializeQuotedDecision(c.sentence,c,response);
    const decision=d.status==="adjudicated-candidate"?"accept":d.status==="rejected-candidate"?"reject":d.reason==="model-abstained"&&response?.morph===null&&response?.quote===null&&["insufficient-context","unsupported-form"].includes(response?.reason)?"abstain":"invalid";
    const correct=decision===c.expected.decision&&(decision!=="accept"||d.morph===c.expected.morph);
    if(correct){stats.correct++;if(decision==="abstain")stats.correctAbstain++;}
    else if(decision==="accept")stats.wrongAccept++;
    else if(decision==="reject")stats.incorrectReject++;
    else if(decision==="abstain")stats.unresolved++;
    else stats.invalid++;
    console.log(JSON.stringify({id:c.id,sentence:c.sentence,surface:c.surface,lemma:c.lemma,expected:c.expected,decision,morph:d.morph??null,validation:d.reason,correct}));
  }
  console.log("SUMMARY",JSON.stringify(stats));
}else throw Error("Use requests or score");
