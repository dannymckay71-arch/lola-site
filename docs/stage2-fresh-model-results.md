# Stage 2 — fresh sentence and morphology comparison

Run: https://github.com/dannymckay71-arch/lola-site/actions/runs/53335034743
Fixture frozen in fb82dd7c8533f170d147606c132ef9e5d2e59520 before running
models; probe commit 5e0af33bd8897ab91a7e2698f5db69c4fb9964df.
All three jobs completed successfully. No new paid service or learner data.

## Scope
60 newly authored natural and adversarial Spanish sentences, 127 lexical
verb/auxiliary occurrences, 124 annotated morphological form checks.
These are new development examples frozen before running the models, not a
native-speaker-verified or externally blind holdout. The annotations cover
lemmas and selected simple morphological forms; they do not establish
compound constructions, expression classification or whole-app accuracy.
Three targets with uncertain form or negative-command function were left
unscored for morphology. The probe counts a missing lexical occurrence as
a failed morphology check where gold morphology is supplied. Both UD
morphology and the Stage 1 labels are normalized to a common subset.

| Engine | Correct lemmas | FP | FN | Correct form | Clean lexical sentences |
|---|---:|---:|---:|---:|---:|
| Stage 1 | 105/127 | 2 | 22 | 104/124 | 39/60 |
| spaCy | 101/127 | 13 | 26 | 94/124 | 35/60 |
| Stanza | 111/127 | 14 | 16 | 98/124 | 46/60 |
| Hybrid candidate fusion (offline) | 121/127 | 2 | 6 | 115/124 | 53/60 |

The fusion calculation retained Stage 1 predictions and added only additional
span+lemma candidates agreed upon by both NLP engines, using the same rule
defined after the first development probe. It did not alter Stage 1's existing
predictions or make gold-dependent decisions when producing candidates.
All 16 extra lexical candidates matched the annotations. Both existing
Stage 1 false positives remained. Additional morphology was counted only
if both analysers agreed on the normalized label; 11 of the new candidates
were correctly labelled (one was explicitly unscored, one did not agree,
and three supplied incorrect tense). This is an offline experiment, not a
working application integration or a new production accuracy claim.

### Important failure even when models agree
- Apenas llegamos al hotel, empezó a nevar. — both proposed present, expected preterite.
- La vendedora nos ofreció ayuda y aceptamos enseguida. — both proposed present, expected preterite.
- No encontramos el restaurante porque habíamos anotado mal la dirección. — both proposed present, expected preterite.

Do NOT promote a tense-specific suggestion merely because both trained
models agree. Shared present/preterite verb forms require contextual
disambiguation; even agreement between engines can be systematically wrong.
17 existing Stage 1 verbal predictions had an overlapping lemma disagreement
from at least one model; those are useful adjudication candidates, not all
defects. Keep exact source phrase search available if classification is
unresolved. Recheck the 9 remaining morphology checks and the 2 lexical
false positives, and obtain an independently annotated test set.

## Decision
The first development probe's 56/56 lexical result was not enough. This
second frozen probe supports the hybrid **candidate-generation** approach:
recall rose from 82.7% to 95.3% (105 to 121 correct of 127), with the two
existing false positives remaining. Correct morphological checks rose from
83.9% to 92.7% (104 to 115 of 124). These numbers are scope-specific, not
general language accuracy.

Next: implement a provider-neutral validation/abstention contract; use
deterministic shared-form gates and constrained contextual adjudication.
Compare independently selected examples before choosing providers, model/data
licences and hosting. Do not ship this experimental fusion as confirmed grammar.
