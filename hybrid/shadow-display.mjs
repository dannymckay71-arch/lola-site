/** Project tentative, validated analysis into a UAT-only example view.
 * Deliberately has no access to the live Context Review catalogue or user store.
 * An outdated edit, deletion, cross-account reference, or conflicting span
 * produces no new example. This is not a grammar-accuracy guarantee.
 */
const overlaps=(a,b)=>a.start<b.end&&b.start<a.end;
const spanOK=(text,s)=>s&&Number.isInteger(s.start)&&Number.isInteger(s.end)&&s.start>=0&&s.end>s.start&&s.end<=text.length&&s.surface===text.slice(s.start,s.end);
export function projectShadowExamples({accountId,sources,snapshots,sourceFilter="all",lemma=null,morph=null,uat=false}={}){
  if(!uat||typeof accountId!=="string"||!accountId)return [];
  if(!Array.isArray(sources)||!Array.isArray(snapshots)||!["all","lessons","flashcards"].includes(sourceFilter))return [];
  const results=[];
  for(const source of sources){
    if(source.accountId!==accountId||!["lessons","flashcards"].includes(source.kind)||source.deleted||typeof source.text!=="string"||!source.id||!source.version)continue;
    if(sourceFilter!=="all"&&source.kind!==sourceFilter)continue;
    const matching=snapshots.filter(s=>s.accountId===accountId&&s.sourceId===source.id&&s.sourceKind===source.kind&&s.sourceVersion===source.version&&s.text===source.text);
    if(matching.length!==1)continue;
    const result=matching[0].analysis;
    if(result?.mode!=="shadow"||!["analysed","cached"].includes(result.status)||!Array.isArray(result.decisions)||!Array.isArray(result.adjudicated)||!Array.isArray(result.conflicts))continue;
    for(const candidate of result.adjudicated){
      if(!spanOK(source.text,candidate)||!candidate.adjudicatedMorph||!candidate.lemma||!Array.isArray(candidate.allowedMorphs)||!candidate.allowedMorphs.includes(candidate.adjudicatedMorph))continue;
      if(result.conflicts.some(c=>overlaps(c,candidate)))continue;
      const decisions=result.decisions.filter(d=>d.id===candidate.id&&d.status==="adjudicated-candidate"&&d.morph===candidate.adjudicatedMorph&&spanOK(source.text,d.evidence));
      if(decisions.length!==1)continue;
      if(lemma&&candidate.lemma!==lemma||morph&&candidate.adjudicatedMorph!==morph)continue;
      const example={sourceId:source.id,sourceKind:source.kind,title:String(source.title??""),text:source.text,lemma:candidate.lemma,morph:candidate.adjudicatedMorph,start:candidate.start,end:candidate.end,surface:candidate.surface,status:"tentative-uat"};
      if(!results.some(x=>x.sourceId===example.sourceId&&x.sourceKind===example.sourceKind&&x.start===example.start&&x.end===example.end&&x.lemma===example.lemma&&x.morph===example.morph))results.push(example);
    }
  }
  return results;
}
