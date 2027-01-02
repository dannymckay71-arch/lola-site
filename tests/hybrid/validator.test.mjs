import assert from "node:assert/strict";
import {buildCandidateReview,buildAdjudicationRequest,validateAdjudication,fromCodePointOffsets,normalizeMorph} from "../../hybrid/candidate-validator.mjs";
const make=(text,surface,lemma,morph)=>{const start=text.indexOf(surface);return {start,end:start+surface.length,surface,lemma,pos:"VERB",features:{tense:morph}}};
const check=(text,surface,lemma,options,morph="present")=>{
  const x=make(text,surface,lemma,morph);
  return buildCandidateReview({text,baseline:[],first:[x],second:[x],legalForms:()=>options});
};
for(const [text,surface,lemma] of [["Apenas llegamos al hotel, empezó a nevar.","llegamos","llegar"],["La vendedora nos ofreció ayuda y aceptamos enseguida.","aceptamos","aceptar"],["No encontramos el restaurante porque habíamos anotado mal la dirección.","encontramos","encontrar"]]){
  const r=check(text,surface,lemma,["present","preterite"]);
  assert.equal(r.provisional.length,0);
  assert.equal(r.queue.length,1);
  const item=r.queue[0];assert.ok(item.reasons.includes("shared-form"));
  const request=buildAdjudicationRequest(text,item);assert.equal(request.input.sentence,text);
  const bad={id:item.id,decision:"accept",morph:"present",reason:"contextual-time",evidence:{start:item.start,end:item.end,surface}};
  assert.equal(validateAdjudication(text,item,bad).status,"abstained");
  const response={...bad,morph:"preterite",reason:"clause-relationship",evidence:{start:0,end:text.length,surface:text}};
  assert.equal(validateAdjudication(text,item,response).status,"adjudicated-candidate");
  assert.equal(validateAdjudication(text,item,{...response,morph:"future"}).status,"abstained");
  assert.equal(validateAdjudication(text,item,{...response,evidence:{start:0,end:6,surface:"wrong!"}}).status,"abstained");
  assert.equal(validateAdjudication(text,item,{...response,id:"another"}).status,"abstained");
  assert.equal(validateAdjudication(text,item,{...response,garbage:1}).status,"abstained");
}
let r=check("La niña cantará mañana.","cantará","cantar",["future"],"future");
assert.equal(r.provisional.length,1);
assert.equal(r.queue.length,0);
r=check("La niña cantará mañana.","cantará","cantar",[],"future");
assert.equal(r.queue[0].reasons[0],"unknown-form");
r=check("La niña cantará mañana.","cantará","cantar",["past"],"present");
assert.equal(r.provisional.length,0);
const txt="😀 Ella cantó.";const cp={start:7,end:12,surface:"cantó",lemma:"cantar",pos:"VERB"};
assert.equal(fromCodePointOffsets(txt,cp).start,8);
assert.throws(()=>fromCodePointOffsets(txt,{...cp,surface:"fake"}));
assert.throws(()=>buildCandidateReview({text:"abc",baseline:[],first:[{start:0,end:4,surface:"abcd",lemma:"ver",pos:"VERB"}],second:[],legalForms:()=>[]}));
assert.equal(normalizeMorph("Mood=Ind|Tense=Past|VerbForm=Fin"),"preterite");
assert.equal(normalizeMorph({Mood:"Sub",Tense:"Imp",VerbForm:"Fin"}),"subjPast");
assert.equal(normalizeMorph({VerbForm:"Ger"}),"gerund");
console.log("PASS candidate validation, shared-form abstention, evidence/offset checks, structured response schema and morphology normalization");
