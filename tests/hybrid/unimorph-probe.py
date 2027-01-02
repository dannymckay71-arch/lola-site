"""Check coverage of UniMorph Spanish morphology data without bundling it.

Usage: python tests/hybrid/unimorph-probe.py /path/to/spa SOURCE_COMMIT
Reads tab-separated lemma/form/features; no lookup guesses, no learner data.
Features are reported raw; this probe does not equate morphological possibility
with contextual correctness. The source dataset is CC BY-SA 3.0:
https://github.com/unimorph/spa
"""
import collections
import json
import pathlib
import sys
import unicodedata

def norm(s):
    return unicodedata.normalize("NFC", s).casefold()

def key(p):
    return norm(p["lemma"]), norm(p["surface"])

def overlap(a,b):
    return a["start"] < b["end"] and b["start"] < a["end"]

HERE=pathlib.Path(__file__).resolve().parent
DATA=json.loads((HERE/"fresh-evidence.json").read_text())
gold=[p for row in DATA["rows"] for p in row["gold"]]
# Reconstruct the pre-adjudication consensus candidates without using gold.
candidates=[]
for row in DATA["rows"]:
    current=row["baseline"]
    for a in row["spacy"]:
        if any(overlap(a,x) for x in current):
            continue
        if any(a["lemma"]==b["lemma"] and overlap(a,b) for b in row["stanza"]):
            candidates.append({**a,"sentence":row["sentence"]})
targets={key(p) for p in gold+candidates}
matches=collections.defaultdict(set)
tag_counts=collections.Counter()
feature_examples=collections.Counter()
lemmas=set()
verb_forms=0
total_rows=0
malformed=0
with open(sys.argv[1],encoding="utf-8") as f:
    for line in f:
        if not line.strip():
            continue
        total_rows+=1
        parts=line.rstrip("\r\n").split("\t")
        if len(parts)!=3:
            malformed+=1
            continue
        lemma, surface, features=parts
        tags=set(features.split(";"))
        if "V" not in tags:
            continue
        verb_forms+=1
        lemmas.add(norm(lemma))
        tag_counts.update(tags)
        feature_examples[features]+=1
        k=(norm(lemma),norm(surface))
        if k in targets:
            matches[k].add(features)
details=[{"sentence":p["sentence"],"surface":p["surface"],"lemma":p["lemma"],"features":sorted(matches[key(p)])} for p in candidates]
summary={
    "source":"https://github.com/unimorph/spa",
    "source_commit":sys.argv[2],
    "declared_license":"CC BY-SA 3.0",
    "rows":total_rows,"malformed":malformed,"verb_lemmas":len(lemmas),"verb_form_rows":verb_forms,
    "gold_occurrences":len(gold),"gold_exact_covered":sum(bool(matches[key(p)]) for p in gold),
    "consensus_candidates":len(candidates),"consensus_exact_covered":sum(bool(matches[key(p)]) for p in candidates),
    "tag_counts":dict(tag_counts),
    "example_feature_sets":dict(feature_examples.most_common(24)),
}
print("SUMMARY",json.dumps(summary,ensure_ascii=False))
for p in details:
    print("CANDIDATE",json.dumps(p,ensure_ascii=False))
for p in gold:
    print("GOLD",json.dumps({"surface":p["surface"],"lemma":p["lemma"],"expected_morph":p.get("morph"),"features":sorted(matches[key(p)])},ensure_ascii=False))
