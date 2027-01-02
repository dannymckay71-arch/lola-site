"""Development benchmark: exhaustive lexical verb spans on synthetic sentences.

Run: python tests/hybrid/probe.py stage1|spacy|stanza [--set fresh]
Exact original character offsets are used. AUX and VERB both count.
This is builder-authored development data, not a blind holdout or a tense audit.
The fresh set additionally labels selected unambiguous morphological forms.
"""
import argparse
import json
import pathlib
import subprocess
import sys
import time
import unicodedata

ROOT = pathlib.Path(__file__).resolve().parents[2]
from fresh_cases import ROWS as FRESH_ROWS
# Every verbal occurrence in these sentences is included, even auxiliaries.
# The lexical target may be ambiguous in tense, but not in its lemma.
ROWS = [
    ("La tienda está cerrada.", [("está", "estar")]),
    ("Abrieron la tienda.", [("Abrieron", "abrir")]),
    ("Espero que tienda la ropa.", [("Espero", "esperar"), ("tienda", "tender")]),
    ("El clima es muy seco.", [("es", "ser")]),
    ("Yo seco la ropa.", [("seco", "secar")]),
    ("El estadio está lleno.", [("está", "estar")]),
    ("Yo lleno el vaso.", [("lleno", "llenar")]),
    ("El suelo está limpio.", [("está", "estar")]),
    ("Limpio el suelo.", [("Limpio", "limpiar")]),
    ("Cuando era niño, vivía en Lugo.", [("era", "ser"), ("vivía", "vivir")]),
    ("Vamos al cine.", [("Vamos", "ir")]),
    ("Vete a la cama.", [("Vete", "ir")]),
    ("Lo sentimos de verdad.", [("sentimos", "sentir")]),
    ("Me siento en la primera fila.", [("siento", "sentar")]),
    ("Me siento feliz.", [("siento", "sentir")]),
    ("El viaje fue inolvidable.", [("fue", "ser")]),
    ("Nos queda poco tiempo.", [("queda", "quedar")]),
    ("Ayer fui al mercado.", [("fui", "ir")]),
    ("Mi hermano fue médico.", [("fue", "ser")]),
    ("Es como mi padre.", [("Es", "ser")]),
    ("Como arroz todos los días.", [("Como", "comer")]),
    ("El regalo es para ti.", [("es", "ser")]),
    ("El tren para en la estación.", [("para", "parar")]),
    ("No hay nada.", [("hay", "haber")]),
    ("Ella nada en el mar.", [("nada", "nadar")]),
    ("El traje es nuevo.", [("es", "ser")]),
    ("Ayer traje un libro.", [("traje", "traer")]),
    ("Dígame su nombre.", [("Dígame", "decir")]),
    ("Siéntense aquí.", [("Siéntense", "sentar")]),
    ("Está duchándose.", [("Está", "estar"), ("duchándose", "duchar")]),
    ("Explícamelo otra vez.", [("Explícamelo", "explicar")]),
    ("No salgan todavía.", [("salgan", "salir")]),
    ("He visto la película.", [("He", "haber"), ("visto", "ver")]),
    ("Nos quedamos sin gasolina.", [("quedamos", "quedar")]),
    ("Pedimos un vino.", [("Pedimos", "pedir")]),
    ("Vos tenés razón.", [("tenés", "tener")]),
    ("Platicamos de todo.", [("Platicamos", "platicar")]),
    ("Necesito agarrar el bus.", [("Necesito", "necesitar"), ("agarrar", "agarrar")]),
    ("Me regalas un vaso.", [("regalas", "regalar")]),
    ("El río pasa por Quito.", [("pasa", "pasar")]),
    ("El bebé tiene frío.", [("tiene", "tener")]),
    ("El botón rojo abre la puerta.", [("abre", "abrir")]),
    ("No veo la salida.", [("veo", "ver")]),
    ("La nota es para la profesora.", [("es", "ser")]),
    ("El lunes pasado llegamos tarde.", [("llegamos", "llegar")]),
    ("Ayer pagué la cuenta.", [("pagué", "pagar")]),
    ("El joven cuenta un cuento.", [("cuenta", "contar")]),
    ("Mi prima se ríe mucho.", [("ríe", "reír")]),
    ("El vaso se rompió.", [("rompió", "romper")]),
    ("La niña está leyendo.", [("está", "estar"), ("leyendo", "leer")]),
]

PRONOMINAL = {"irse":"ir", "sentarse":"sentar", "sentirse":"sentir",
              "ducharse":"duchar", "quedarse":"quedar", "reírse":"reír", "romperse":"romper",
              "cuidarse":"cuidar", "levantarse":"levantar", "detenerse":"detener", "preocuparse":"preocupar", "olvidarse":"olvidar"}

def norm(lemma):
    lemma = unicodedata.normalize("NFC", lemma.lower().strip())
    return PRONOMINAL.get(lemma, lemma)

def expected(text, verbs):
    out = []
    cursor = 0
    for annotation in verbs:
        surface,lemma,*morph=annotation
        start = text.index(surface, cursor)
        end = start + len(surface)
        out.append({"start":start, "end":end, "lemma":lemma, "surface":surface, **({"morph":morph[0]} if morph else {})})
        cursor = end
    return out

def token(start, end, lemma, pos, features=None):
    return dict(start=start, end=end, lemma=norm(lemma), pos=pos, features=features or {})

def stage1(texts):
    js = r"""
const fs=require("fs"),vm=require("vm");
const html=fs.readFileSync(process.argv[1],"utf8");
const texts=JSON.parse(fs.readFileSync(0,"utf8"));
const start=html.indexOf("    const contextTenses="),end=html.indexOf("    // Optional Context Review interface",start);
if(start<0||end<start)throw Error("Stage 1 recognition source not found");
const sandbox=vm.createContext({texts});
vm.runInContext('const languages={target:"es"};\n'+html.slice(start,end),sandbox);
const rows=vm.runInContext(`texts.map((text,n)=>{
 const corpus=contextBuildCorpus([{id:String(n),title:"Benchmark",text}]);
 const rows=[];
 for(const p of corpus.passages) for(let i=0;i<p.tokens.length;i++){
  const t=p.tokens[i];
  for(const v of contextResolveVerb(p,i))rows.push({start:p.start+t.offset,end:p.start+t.end,lemma:v.verb,pos:"VERB",features:{tense:v.tense}});
 }
 return rows;
})`,sandbox);
console.log(JSON.stringify(rows));
"""
    result = subprocess.run(["node", "-e", js, str(ROOT / "index.html")],
                            input=json.dumps(texts), text=True, capture_output=True, check=True)
    return json.loads(result.stdout), {"engine":"stage1", "model":"local rules"}

def spacy_engine(texts):
    import spacy
    engine = spacy.load("es_core_news_sm", disable=["ner"])
    docs = engine.pipe(texts)
    rows = []
    for doc in docs:
        rows.append([token(t.idx, t.idx+len(t.text), t.lemma_, t.pos_, t.morph.to_dict())
                     for t in doc if t.pos_ in {"AUX", "VERB"}])
    return rows, {"engine":"spacy", "version":spacy.__version__, "model":engine.meta.get("version"),
                  "license":engine.meta.get("license")}

def stanza_engine(texts):
    import stanza
    import torch
    torch.set_num_threads(2)
    engine = stanza.Pipeline(lang="es", processors="tokenize,mwt,pos,lemma,depparse",
                             use_gpu=False, download_method=None, verbose=False)
    rows = []
    # A Stanza Token may be expanded into multiple Words (enclitics).
    # Preserve its original unexpanded source span for each verbal word.
    for text in texts:
        doc = engine(text)
        row = []
        for sentence in doc.sentences:
            for t in sentence.tokens:
                for w in t.words:
                    if w.upos in {"AUX", "VERB"}:
                        row.append(token(t.start_char, t.end_char, w.lemma, w.upos, w.feats))
        rows.append(row)
    return rows, {"engine":"stanza", "version":stanza.__version__, "model":"es/default",
                  "packages":{k:getattr(v.config,"get",lambda *_:None)("model_path") for k,v in engine.processors.items()}}

def morph_label(features):
    if isinstance(features,str):
        features=dict(item.split("=",1) for item in features.split("|") if "=" in item)
    if not isinstance(features,dict):
        return None
    if features.get("tense"):
        return features["tense"]
    form=features.get("VerbForm")
    if form in {"Inf","Ger","Part"}:
        return {"Inf":"infinitive","Ger":"gerund","Part":"participle"}[form]
    mood,tense=features.get("Mood"),features.get("Tense")
    if mood=="Imp": return "imperative"
    if mood=="Cnd": return "conditional"
    if mood=="Sub": return {"Pres":"subjPresent","Past":"subjPast","Imp":"subjPast","Fut":"subjFuture"}.get(tense)
    if mood=="Ind": return {"Pres":"present","Past":"preterite","Imp":"imperfect","Fut":"future"}.get(tense)
    return None

def score_row(text, gold, predictions):
    available = list(range(len(gold)))
    matched = []
    false_positive = []
    seen = set()
    for p in predictions:
        if not (isinstance(p["start"], int) and isinstance(p["end"], int) and 0 <= p["start"] < p["end"] <= len(text)):
            raise ValueError(f"invalid offsets: {p!r} in {text!r}")
        p = {**p, "lemma":norm(p["lemma"]), "surface":text[p["start"]:p["end"]]}
        key = p["start"], p["end"], p["lemma"]
        if key in seen:
            continue
        seen.add(key)
        # Attached pronouns may extend the expected surface beyond the model verb.
        found = next((i for i in available if p["lemma"]==gold[i]["lemma"] and
                      p["start"]<gold[i]["end"] and gold[i]["start"]<p["end"]), None)
        if found is None:
            false_positive.append(p)
        else:
            available.remove(found)
            p["expected_morph"]=gold[found].get("morph")
            p["actual_morph"]=morph_label(p.get("features"))
            matched.append(p)
    return {"sentence":text,"gold":gold,"matched":matched,
            "false_positive":false_positive,"false_negative":[gold[i] for i in available]}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("engine", choices=["stage1","spacy","stanza"])
    parser.add_argument("--set",choices=["development","fresh"],default="fresh")
    args = parser.parse_args()
    rows = FRESH_ROWS if args.set=="fresh" else ROWS
    texts = [s for s,_ in rows]
    start = time.monotonic()
    preds, metadata = {"stage1":stage1,"spacy":spacy_engine,"stanza":stanza_engine}[args.engine](texts)
    elapsed = time.monotonic()-start
    assert len(preds)==len(rows)
    reports = [score_row(s,expected(s,verbs),actual) for (s,verbs),actual in zip(rows,preds)]
    tp,fp,fn = (sum(len(r[k]) for r in reports) for k in ["matched","false_positive","false_negative"])
    morph_total=sum("morph" in g for r in reports for g in r["gold"])
    morph_correct=sum(p.get("expected_morph") is not None and p["actual_morph"]==p["expected_morph"] for r in reports for p in r["matched"])
    summary = dict(metadata=metadata,dataset=args.set,sentences=len(rows),gold_verbs=tp+fn,
                   morph_expected=morph_total,morph_correct=morph_correct,
                   true_positives=tp,false_positives=fp,false_negatives=fn,
                   precision=round(tp/(tp+fp),4) if tp+fp else None,
                   recall=round(tp/(tp+fn),4) if tp+fn else None,
                   clean_sentences=sum(not r["false_positive"] and not r["false_negative"] for r in reports),
                   total_seconds_including_model_load=round(elapsed,3))
    print("SUMMARY",json.dumps(summary,ensure_ascii=False))
    for row in reports:
        print("ROW",json.dumps(row,ensure_ascii=False))
    return summary

if __name__=="__main__":
    main()
