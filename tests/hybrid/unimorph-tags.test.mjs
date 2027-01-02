import assert from "node:assert/strict";
import {spanishUniMorphLabel as label} from "../../hybrid/unimorph-tags.mjs";
const examples={"V;IND;PRS;3;SG":"present","V;IND;PST;PFV;3;SG":"preterite","V;IND;PST;IPFV;3;SG":"imperfect","V;IND;FUT;1;SG":"future","V;COND;1;SG":"conditional","V;SBJV;PRS;2;SG;INFM":"subjPresent","V;SBJV;PST;LGSPEC1;1;PL":"subjPast","V;IMP;INFM;2;SG;DAT;PRO;3;SG":"imperative","V;NFIN":"infinitive","V;V.CVB;PRS;DAT;PRO;3;PL":"gerund","V;V.PTCP;PST;MASC;SG":"participle"};
for(const [raw,expected] of Object.entries(examples))assert.equal(label(raw),expected);
for(const raw of ["N;SG","V;IND;PST","V;ACC;PRO;3;SG","V;IND;SBJV;PRS","V;IND;PST;PFV;IPFV","V;NFIN;IMP"])assert.equal(label(raw),null);
console.log("PASS UniMorph Spanish feature mapping and refusal of unsupported/contradictory tags");
