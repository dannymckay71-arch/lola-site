# Stage 2 — structured adjudication and cache prototype

## Evidence and scope

This is isolated development, not a live AI service or production release. No learner content or credentials have been sent to a new service, and no paid API has been activated. The structured adjudication replay uses builder-authored decisions on already-seen synthetic examples. It tests the contract, not independent model accuracy.

The prior 60-sentence probe compared Stage 1 with spaCy and Stanza. UniMorph lookup reduced the provisional consensus set to 2 and queued 14 for adjudication, including the three known wrong tense agreements. The offline replay accepted 12 decisions (all 12 matched the reference labels) and left 2 unresolved. It also creates 54 additional disputed candidate tasks (45 conflicting with existing rules, 9 one-model hypotheses). These are candidates, not counts of demonstrated errors. They have not yet been adjudicated.

## Contract

- Structured provider response must cite an exact, uniquely identifiable quote from the original sentence; offsets are derived locally.
- Unknown words, unsupported grammatical labels, ambiguous evidence and conflicting decisions are withheld, not guessed.
- The cache is account-, source-, language-, text-, surrounding-context- and version-scoped. Only structurally valid results may be cached; a successful structural check is **not** proof of grammatical accuracy.
- Requests are coalesced; timeouts, invalid output and unavailable storage preserve the fallback reading workflow. Deletion invalidates outstanding requests, preventing stale results from repopulating the cache.
- The cache is in memory; persistent account-controlled storage and a real provider are not connected. A production storage adapter must verify access, deletion and failure behavior independently.
- Source scope deliberately sacrifices cross-source cache sharing for dependable deletion.

## Next work

Connect the provider-neutral orchestration to a synthetic isolated demo, evaluate unseen sentences with independent review and test the actual UI under mobile, timeout, invalid response and offline conditions. Decide on external service credentials, cost limits and data handling only before a real remote integration. No production merge until UAT and evidence justify it.

## Integrated shadow replay

The provider-neutral pipeline now connects the lexical/NLP candidate review, bounded batch adjudication, cache, conflict quarantine and fallback. The 60 previously seen synthetic sentences processed end to end in a local run: 33 eligible batches, 33 repeated requests satisfied from cache, 12 accepted candidates and 30 deferred/ineligible candidate tasks. The fixture intentionally abstains on additional disputed candidates. Neither the agreed candidates nor the adjudication results modify the app or demo catalogue. The Stage 2 GitHub validation workflow is enabled on the isolated branch; initial and pipeline unit-test runs passed. The complete replay run was triggered separately. A real provider, unseen benchmark and browser integration remain pending.
