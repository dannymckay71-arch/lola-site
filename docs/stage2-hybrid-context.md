# Stage 2 — Hybrid Context Review (technical discovery)

Status: approved direction; implementation and provider selection pending comparative evaluation. Stage 1 remains a separate release candidate at 61003fbff997c373c81fd2ddd14e0c33cf86a207. No production deployment, new paid service, model download, or transfer of learner text is authorised by this document.

## Objectives
- Prefer correct, evidence-grounded recognition to a large number of suggestions.
- Keep the user's own reading and flashcards as the only example sources; never generate example text for Context Review.
- Keep the existing UI, saved reading, vocabulary, and practice history unchanged.
- Analyse new or changed material once, reuse results across review searches, and support language-specific adapters rather than spreading Spanish assumptions throughout the UI.

## 1. Compare candidate linguistic engines
The current engine lives in index.html (contextBuildCorpus, contextResolveVerb, contextPatternMatches, contextRecognisedExpressions) and generates its catalogue from the user's source text. Its Stage 1 regression suite includes 486 conventional recognition assertions and 388 focused assertions across lesson, flashcard and combined source modes. These are regression checks, not a fresh blind benchmark.

Evaluate spaCy Spanish and Stanford Stanza Spanish models using the same synthetic/publicly supplied sentences. Compare grammatical role, lemma, mood, tense, multiword token handling, clitics, compound tenses, dialect/region variants, offsets, model load time, runtime latency, memory and commercially suitable model/data licences. Use genuinely unseen holdout examples, separately reviewed; do not optimise against holdout results. Report whole-sentence collateral false positives, false negatives, unresolved cases, coverage and precision, not only the target word. Neither candidate has yet been run in this workspace.

Candidate references:
- https://spacy.io/models/es/
- https://stanfordnlp.github.io/stanza/available_models.html

## 2. Provider-neutral analysis contract
Input: language, original exact sentence, optional neighbouring context if expressly permitted, engine version. Output: exact source offsets (define one offset convention), token/multiword spans, lemma, part of speech, morphological attributes, confidence/evidence status, validated construction IDs, provenance of decisions. Store unresolved candidates separately from confirmed examples. An engine should never fabricate or rewrite a source sentence. Validate offsets against original text; reject unsupported labels and malformed output. Map language-specific grammar features to stable UI catalogue IDs independently of provider. Language packs own the morphology, expressions and patterns; shared source handling, indexing and deduplication remain language-agnostic.

## 3. AI adjudication spike
After comparing NLP candidates, evaluate an optional LLM with structured outputs on difficult and disagreeing analyses, plus a sample of apparently confident results for systematic errors. Evidence for labels comes from the sentence itself; model self-reported confidence alone is insufficient. Use the existing rules as an independent signal and validator, not as an assumption that they are correct. Unresolved disagreement should suppress the contested classification while preserving exact phrase search. Compare results with the NLP-only and Stage 1 baselines on a frozen independent holdout; use native-speaker review where possible. Do not choose an AI provider or pricing tier before measuring accuracy, latency and cost on test material.

## 4. Architecture and data lifecycle
- Existing Firebase Authentication and Firestore application: consider an authenticated server-side analysis endpoint, subject to verified hosting/billing costs and security. Never expose provider credentials to the client. A free/local experiment is preferable before enabling any paid backend.
- Cache per language, exact source text plus relevant surrounding context, analysis schema, NLP model, prompt/rules version. Keep caches scoped to the account by default. Preserve source linkage outside cached analysis; edits invalidate only affected sentences. Delete cached material with the corresponding source/account.
- Run analysis asynchronously for imported/edited reading and flashcards. Index confirmed results locally, with loading/availability indicated non-disruptively. Do not block reading, translation, or card rating. Re-index existing sources without modifying user data, with resumable batches and bounded requests.
- If the optional backend is unavailable or quota exhausted, continue exact search and clearly distinguish conservative Stage 1 suggestions from hybrid-confirmed examples; never silently pass contested results as validated. Limit retries, apply auth and per-account rate/budget controls, and avoid storing raw text in operational logs.
- Before enabling remote analysis of learner material, disclose the provider and text sent, document retention, obtain appropriate user choice and verify access/isolation, deletion and cost controls. No personal learner content in the benchmark.

## 5. Release gates (proposed, to confirm after measuring the baseline)
- Retain all Stage 1 regression passes in reading, flashcard and all-source modes or explicitly justify changed/ambiguous labels. Add exact source span, clitic, accent, cross-language and deduplication tests.
- On independent held-out natural and adversarial sentences, materially reduce false positives and improve useful coverage over Stage 1; publish metrics and remaining limitations. Report per-category and sentence-level failures as well as aggregate scores.
- Measure cold/warm import analysis and cached review responsiveness; no blocking of reading, no repeated re-analysis on ordinary searches, demonstrable cost ceiling and graceful offline/failed-provider fallback.
- Test source edits, deletion, duplicates, accounts, old saved data, availability failures, invalid provider outputs, and desktop/mobile browser flows. UAT in an isolated demo with synthetic data, then review release decision separately.

## Work sequence
1. Final Stage 1 UAT/release decision remains independent.
2. Set up runnable isolated NLP comparison and obtain the separate blind reference/holdout set.
3. Select the best accuracy/resource tradeoff and design the normalized adapter.
4. Test constrained AI adjudication, compare measured incremental improvement and cost.
5. Integrate caching/indexing/security/fallback into an isolated Stage 2 demo; run regression and browser acceptance tests.
6. Seek decision on production release only after results and cost are visible.

No new user-facing features, no grammar tables, no gamification. This document establishes the work plan only; it does not claim a hybrid engine already exists.
