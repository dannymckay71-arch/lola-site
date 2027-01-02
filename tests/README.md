# Context Review recognition — Stage 1 regression tests

Run with Node.js 20+ (no network or packages required):

```sh
node tests/context-recognition.test.mjs
node tests/context-recognition.test.mjs index.html tests/context-challenge.json
node tests/context-recognition.test.mjs review-demo.html
node tests/context-recognition.test.mjs review-demo.html tests/context-challenge.json
```

The test executes the same local recognition code used by Lola. The reference
fixture contains the reported failure classes and original Spanish examples.
The challenge fixture was written after the initial implementation and exposed
additional errors that were subsequently corrected. These are regression examples,
not a professionally annotated or independently sampled accuracy benchmark.
A positive check requires the matching lemma/tense or language pattern;
a negative check requires its absence. Some deliberately ambiguous fragments are
expected to be omitted rather than guessed. Both lesson and demo app use the same
recogniser. The additional occurrence test checks source offsets, lesson precedence,
deduplication and continued access through exact phrase search.

## Scope and limitations

This is a conservative local rule-based recogniser, not a trained linguistic model.
Spanish homographs, shared conjugations, imperative ambiguity, temporal cues,
compound verbs, selected attached pronouns and pattern complements receive
additional contextual checks. It still cannot parse arbitrary syntax, disambiguate
every possible reading, or guarantee correct suggestions. Some legitimate examples
will be omitted, particularly short flashcard fragments, implicit subjects, less
common vocabulary, adjective/passive participle uses and complex clauses.
Common expression suggestions still use lexical matching and recurring combinations.
No learner data is sent to a new service. This branch is not a production deployment.
