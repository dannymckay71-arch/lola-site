/** Language-specific mapping of observed UniMorph Spanish feature sets.
 * Feature rows describe possible word forms, never a contextually proven tense.
 * Data licence: UniMorph Spanish, https://github.com/unimorph/spa (CC BY-SA 3.0).
 * This implementation is a mapper, not a distributed dictionary.
 */
export function spanishUniMorphLabel(row){
  if(typeof row!=="string")return null;
  const tags=new Set(row.split(";"));
  if(!tags.has("V"))return null;
  const has=t=>tags.has(t);
  // Reject unsupported or conflicting categories instead of guessing.
  const forms=["NFIN","V.CVB","V.PTCP"].filter(has);
  const moods=["IND","SBJV","IMP","COND"].filter(has);
  if(forms.length>1||moods.length>1||forms.length&&moods.length)return null;
  if(forms[0]==="NFIN")return "infinitive";
  if(forms[0]==="V.CVB")return "gerund";
  if(forms[0]==="V.PTCP")return "participle";
  if(moods[0]==="IMP")return "imperative";
  if(moods[0]==="COND")return "conditional";
  const tenses=["PRS","PST","FUT"].filter(has);
  if(tenses.length!==1)return null;
  if(moods[0]==="SBJV")return {PRS:"subjPresent",PST:"subjPast",FUT:"subjFuture"}[tenses[0]];
  if(moods[0]==="IND"){
    if(tenses[0]==="PRS")return "present";
    if(tenses[0]==="FUT")return "future";
    if(has("PFV")!==has("IPFV"))return has("PFV")?"preterite":"imperfect";
  }
  return null;
}
