# Stage 2 — UniMorph Spanish coverage evaluation

Source: https://github.com/unimorph/spa at b9655efb0e5ce0f99809badaa7f4e93017ab8430;
upstream declares CC BY-SA 3.0 (https://creativecommons.org/licenses/by-sa/3.0/).
GitHub Actions run https://github.com/dannymckay71-arch/lola-site/actions/runs/53336729232 completed successfully. The runner downloaded the source dataset temporarily, and the application does not bundle or distribute it. A small feature-evidence fixture derived from the source is marked with its attribution, source revision and licence.

## Actual measured coverage
- 1,196,245 data rows, including 1,048,576 rows marked V and 6,695 distinct normalized V lemmas. This measured count differs from the upstream README's 6,812 verb-lemma statistic; do not assume either implies completeness.
- 109/127 lexically annotated occurrences in the 60-sentence probe had exact surface+lemma coverage.
- 15/16 supplemental consensus candidates had exact coverage, including all seven previously unknown forms.
- Some common forms were missing (e.g. preparar, tener, poner and aceptamos for aceptar); UniMorph is complementary, not sufficient on its own.

## Gate replay
Implemented a separate Spanish UniMorph tag-to-label mapper and tests. The gate combines possible labels from the existing Lola conjugation tables and the actual UniMorph candidate evidence. It does not treat possible morphology as contextual truth.
- Previously 0 provisional, 16 queued (7 unknown forms).
- With the combined reference data 2 provisional, 14 queued (0 unknown forms), both provisional lexical and morphological labels matched the test annotation.
- All three correlated wrong tense proposals still routed to adjudication. Model disagreement, lexical collisions and shared forms remain explicitly tentative.
- 23 baseline disagreement occurrences and 9 single-source candidates still require adjudication design.
- No production integration or paid service; the model response schema remains unconnected to a real LLM.

Verification:
```sh
node tests/hybrid/unimorph-tags.test.mjs
node tests/hybrid/replay-validator.mjs --unimorph
```

## Next action (for the next development session)
Evaluate constrained contextual AI adjudication on the 14 shared/ambiguous candidates plus the baseline-conflict and single-source categories. First run an offline structured-response comparison using synthetic test material and a separate, fixed reference set, and document which are true linguistic decisions versus mock/structural validation. Before live integration choose a provider and cost limit with Danny if credentials/billing are required. Do not make a paid API call or pass personal learner material. Use the injected morphology adapter and retain conservative abstention for every unsupported candidate. Consider the selected resource's attribution/share-alike terms, dependency/model licences and commercial design before shipping any dataset; obtain appropriate review. Prepare the analysis cache and isolated demo after accuracy and cost feasibility are established.

This is an evaluation of a public dataset against a builder-labelled development set, not independent proof of production language accuracy.
