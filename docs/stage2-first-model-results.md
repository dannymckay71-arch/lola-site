# Stage 2 development benchmark — first real model runs

Run: https://github.com/dannymckay71-arch/lola-site/actions/runs/53334453269
Source: b4da69bce36ed93cfecfe04e2e50e1335695ab65
All three jobs completed successfully. The earlier spaCy installation failed
because of its CLI dependency resolution; the rerun pinned compatible typer
and click packages. No paid APIs, no learner data, no deployment.

## Scope and metrics
50 synthetic Spanish sentences, 56 explicitly annotated verb/auxiliary
occurrences. Scoring requires overlapping source spans and matching normalized
lemmas; predicted verbal spans without a corresponding gold occurrence are
false positives. This is a lexical verb-*lemma* test, NOT an evaluation of
tense, mood, language patterns, expressions, translation or full UI output.
Many examples were drawn from known Stage 1 defects and contrasts; the
builder annotated all of them. This is development data, not an independent
or representative benchmark, so it favours the existing targeted rules.

| Engine | Correct | False positives | Missed | Precision | Recall | Clean sentences |
|---|---:|---:|---:|---:|---:|---:|
| Stage 1 | 51 | 0 | 5 | 100% | 91.1% | 45/50 |
| spaCy 3.8.7 / es_core_news_sm 3.8.0 | 40 | 6 | 16 | 87.0% | 71.4% | 34/50 |
| Stanza 1.10.1 / Spanish combined default | 39 | 10 | 17 | 79.6% | 69.6% | 33/50 |

Elapsed including model load for 50 sentences: Stage 1 1.33s, spaCy 0.885s,
Stanza 6.517s. These are separate cold-runner timings, not production latency
benchmarks. spaCy's loaded model metadata reports GNU GPL 3.0. Review the
exact package/model/data licences before selecting a commercial deployment.

## Exploratory candidate fusion (offline log analysis, not deployed)
Preserve Stage 1 raw predictions. For each additional spaCy verbal span,
add it as a *candidate* only when Stanza returns the same normalized lemma at
an overlapping span AND Stage 1 has no overlapping verbal prediction.
The experiment uses all actual predictions reconstructed from each job's
matched and false-positive arrays; no ground-truth filtering during fusion.
Re-score the combined candidates against the same development fixture.

Result: 56/56 correct lexical occurrences, zero false positives, 0 misses,
50/50 clean sentences on this small development set. Both trained models
recovered the same five omitted lemma occurrences:

- Nos quedamos sin gasolina. — quedar
- Pedimos un vino. — pedir
- Platicamos de todo. — platicar
- El río pasa por Quito. — pasar
- El botón rojo abre la puerta. — abrir

The first three do not unambiguously establish present vs preterite. They
must remain unavailable as confirmed tense-specific examples when that
distinction is unresolved. Lexical success does not prove tense recognition.
Consensus is not guaranteed truth; both engines can make correlated errors.
This fusion rule was derived after seeing these results, so it needs a
frozen genuinely unseen test set before any deployment decision.

## Recommendation
Keep Stage 1 as baseline/fallback. Evaluate linguistic signals as candidate
generators rather than adopting either model as a standalone replacement.
Run a blind, natural and adversarial sentence-level holdout next, including
tense/mood and pattern recognition. Evaluate normalized morphology, handling
of ambiguous cases, and selective AI adjudication only after measuring
incremental improvement, latency, data handling and cost.
