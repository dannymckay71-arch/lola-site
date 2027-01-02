# Stage 2 — candidate adjudication gate prototype

Implementation: hybrid/candidate-validator.mjs. Run:
```sh
node tests/hybrid/validator.test.mjs
node tests/hybrid/replay-validator.mjs
```

The module is a provider-neutral pure testable component, with an injected
Spanish morphology adapter. It validates exact UTF-16 source spans, converts
Python code point offsets, normalizes common grammatical labels, separates
model agreement, single-source signals and baseline conflicts, and builds a
bounded structured adjudication request. Response validation requires the
same ID, a supported label, exact original contextual evidence, and an
abstain/reject path. Model-supplied contextual evidence is structurally
checked, not guaranteed to be linguistically correct. No model is contacted,
no account data is sent, and nothing is yet integrated into the catalogue.

## Replay of the actual 60-sentence model comparison
The synthetic benchmark evidence from run 53335034743 is saved in
tests/hybrid/fresh-evidence.json. The replay uses the current Stage 1
conjugation and lexical ambiguity tables to test the provider-neutral gate.

- 16 supplemental consensus candidates: 0 automatically promoted;
  16 require adjudication.
- All three observed correlated wrong tense suggestions were caught by the
  shared-form guard (llegamos, aceptamos, encontramos).
- Queue reasons include 7 unknown forms, 9 shared forms, 4 lexical
  ambiguities and 1 morphology disagreement (reasons may overlap).
- 23 baseline occurrences have overlapping lemma or morphology disagreement
  from a trained model; these are investigation candidates, not 23 confirmed
  defects. 9 additional single-source proposals are held for review.
- Unit tests exercise shared forms, malformed decisions, incorrect evidence,
  unsupported labels, accented text and non-BMP source offset conversion.

The gate is deliberately conservative. It currently withholds all additional
consensus matches on this set, so it does not deliver the lexical recall
improvement to end users yet. Seven new proposals cannot be accepted because
the existing narrow conjugation data does not supply legal labels; do not
try to resolve this by trusting AI-generated unsupported labels.

## Next
1. Evaluate a broader trustworthy Spanish morphology data source and licence,
   so unknown but plausible lemmas can be checked against full lexical forms.
   Keep the language-specific adapter replaceable for future languages.
2. Exercise the structured adjudication contract on independently annotated
   known/shared-form cases, and measure accuracy versus abstention. No
   credentials, paid service or provider choice has yet been made.
3. Add baseline-conflict and one-source adjudication to the same contract;
   preserve source links and refuse unsupported claims. Evaluate a separate
   frozen holdout; then implement cache and isolated end-to-end demo.

This is a safety/architecture prototype plus a replay regression test, not
validated AI performance, a new production feature or a deployment.
