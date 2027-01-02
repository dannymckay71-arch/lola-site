/**
 * Shadow-mode Stage 2 pipeline: no service is enabled by default, and no
 * result is promoted to a learner-visible grammatical assertion.
 */
import {createAnalysisCache} from "./analysis-cache.mjs";
import {buildCandidateReview,buildDisputedTasks,buildQuotedAdjudicationRequest,materializeQuotedDecision,separateAdjudicationConflicts} from "./candidate-validator.mjs";

function validDecisions(responses,items,text){
  if(!Array.isArray(responses)||responses.length!==items.length)return false;
  return items.every(item=>{
    const matches=responses.filter(r=>r?.id===item.id);
    if(matches.length!==1)return false;
    const raw=matches[0],decision=materializeQuotedDecision(text,item,raw);
    if(raw.decision==="abstain")return decision.reason==="model-abstained"&&raw.morph===null&&raw.quote===null&&["insufficient-context","unsupported-form"].includes(raw.reason);
    return ["adjudicated-candidate","rejected-candidate"].includes(decision.status);
  });
}

/** Inject a batch adjudicator explicitly; use only synthetic fixtures until a
 * real service, privacy boundary and expenditure limit have been approved.
 * Language adapter and NLP predictions belong to the caller, not the model.
 */
export function createSentenceAnalysis({adjudicateBatch,store,timeoutMs=12000,maxTasks=8}={}){
  if(!Number.isInteger(maxTasks)||maxTasks<1||maxTasks>32)throw Error("Invalid task budget");
  const cache=createAnalysisCache({store,timeoutMs,validateResult:(responses,input)=>{
    const context=JSON.parse(input.context);
    return validDecisions(responses,context.items,input.text);
  }});
  async function analyze({accountId,sourceId,text,language="es",context="",versions,baseline,first,second,legalForms,lexicallyAmbiguous}){
    // Stage 1 remains untouched: no pipeline result overrides it.
    const adapter={legalForms,lexicallyAmbiguous},review=buildCandidateReview({text,language,baseline,first,second,...adapter});
    const allTasks=[...review.queue,...buildDisputedTasks(review,adapter)];
    const eligible=allTasks.filter(t=>t.allowedMorphs.length>0);
    const items=eligible.slice(0,maxTasks);
    const base={mode:"shadow",baseline:review.baseline,provisional:review.provisional,adjudicated:[],conflicts:[],taskCount:allTasks.length,requested:0,deferred:allTasks.length};
    if(!items.length||typeof adjudicateBatch!=="function")return {...base,status:items.length?"provider-disabled":"no-eligible-tasks"};
    const request=items.map(item=>buildQuotedAdjudicationRequest(text,item));
    // Cache scope includes exact task identity and the context used by the
    // provider, not merely sentence text. Store no account IDs in the request.
    const cacheContext=JSON.stringify({surrounding:context,items:items.map(({id,start,end,surface,lemma,allowedMorphs,reasons})=>({id,start,end,surface,lemma,allowedMorphs,reasons}))});
    const outcome=await cache.run({accountId,sourceId,language,text,context:cacheContext,versions},
      (_,opts)=>adjudicateBatch({requests:request,surroundingContext:context},opts));
    if(!["cached","analysed"].includes(outcome.status))return {...base,status:outcome.status,requested:items.length};
    const decisions=items.map(item=>materializeQuotedDecision(text,item,outcome.result.find(r=>r.id===item.id)));
    // Provisional candidates are not published; overlapping accepted
    // adjudications disagreeing on lemma or morphology are quarantined.
    const separated=separateAdjudicationConflicts(items,decisions);
    return {...base,...separated,decisions,status:outcome.status,requested:items.length,deferred:allTasks.length-items.length};
  }
  return {analyze,invalidateSource:cache.invalidateSource,invalidateAccount:cache.invalidateAccount};
}
