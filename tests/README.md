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

## Independent review follow-up (Gemini and Claude)

```sh
node tests/context-independent.test.mjs
node tests/context-independent.test.mjs review-demo.html
```

The fixture retains all 108 Gemini and 170 Claude test sentences and their
original focus/notes. The builder added 329 focused regression checks derived
from those reviews, plus 21 contrast checks. The tests exercise lesson-only,
flashcard-only and combined sources. The original Stage 1 matcher passed
265/350; the follow-up passes 350/350, in each source mode, in both app and
demo. These are **builder-authored regression assertions after feedback**,
not the reviewers' independent score or a comprehensive precision/recall
measurement. Exact phrase checks are explicitly distinguished from pattern
or verb recognition. Ambiguous cases such as "Nos quedamos sin gasolina",
"¡Cómo nos reímos!" and "Platicamos el lunes" are not assigned a tense
without additional evidence. Adjectival participles remain conservatively
omitted. The new clitic recognition derives spellings from the supported
paradigm rather than assuming a suffix proves a verb. The broader lexicon,
contextual guards and negative-command handling remain heuristic and need a
fresh, independent review of actual outputs before production release.

## Claude's second browser review

Claude's own unseen 84-sentence challenge improved from 49/84 to 71/84
at dcc4cff, but identified further noun/adjective collisions, missed verbs
and an overly broad temporal pattern. This follow-up covers the 13 reported
sentences with concrete defects (including the four ordinary omissions)
and 12 contrast sentences, with 38 checks: dcc4cff passed 23/38 and the updated
engine passes 38/38. All 350 existing checks still pass. Each check is run
in lesson, flashcard and combined source modes in both app and demo.

The full new 84-sentence challenge was not provided to the builder, so this
is a targeted regression result, not an independent rerun of that challenge.
The previous six ambiguous tense/mood cases remain conservatively omitted
where context does not resolve them. Browser acceptance, translation and
audio checks are separate from this rule-engine test.
