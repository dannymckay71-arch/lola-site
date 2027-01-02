# Stage 2: local model and demo-browser gate

## Current experiment
A second, frozen 24-case synthetic focus set covers lexical collisions, shared present/preterite forms, the negative command, enclitics and appropriate abstention. The expected labels were committed before the model runner (fixture c1f2c67a26837eeff58333501fbaafec45446a2e). This is builder-labelled, not independent native-speaker data. The model only sees the original sentence, candidate lemma/allowed forms and a constrained JSON request, not expected decisions.

The Qwen2.5-1.5B-Instruct public model card declares Apache-2.0 (https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct). It is a feasibility candidate, not the selected production model. Download weights to the public CI runner, record the exact resolved revision, run CPU inference in process, validate strict JSON and unique exact source quotes without rewriting model responses. No new paid AI API or learner data. A timeout, unavailable download, malformed response, wrong accept or wrong reject is measured, not hidden. The score is focus-level accuracy, not whole-sentence or whole-app accuracy.

Run: https://github.com/dannymckay71-arch/lola-site/actions/runs/53338928805

At the time of starting the run, CPU dependency installation and gold-free request generation had succeeded; inference was still in progress. No claim of model accuracy until the scoring step completes. The synthetic output and score are workflow artifacts. If this small model fails, do not move its output into user-visible examples. Consider a better model/hosting alternative and the user's explicit cost/data authorization before any external paid integration.

## Browser
A separate Playwright smoke workflow tests the actual isolated Stage 1 review demo at 1440x900 and 390x844 with extra synthetic homograph examples, source filters, clearing/restarting searches and overflow checks. Actual browser execution is delegated to CI because the local browser binary was missing. This establishes the baseline for later hybrid UI integration, not real AI, translation, audio, or device end-to-end UAT.

## Next
Inspect the workflow logs and actual evaluation numbers; fix only genuine test/setup defects (without changing frozen expected labels). Implement the display-side projection of *shadow* results with no live catalogue mutation when useful, but keep actual model results unpublished until independent validation. Progress to UAT only if accuracy and fallback behavior meet the acceptance conditions. Production remains untouched.

## Browser and projection checkpoint
The first browser workflow failed during Playwright installation because ubuntu-latest resolved to unsupported Ubuntu 26.04. Pinning Ubuntu 24.04 resolved the setup failure. Actual browser smoke run https://github.com/dannymckay71-arch/lola-site/actions/runs/53339234603 completed successfully at both viewport widths. No assumption of real phone, translation, TTS, sign-in, sync or hybrid UI verification.

The UAT-only shadow display projection now maps structurally adjudicated candidates to exact original spans, requiring matching account, source, type, version and text. It refuses outdated, deleted, duplicate, conflicting, unadjudicated or failed results. Locally tested; it is deliberately not exposed to the existing review UI yet. Model inference remained in progress when this note was added.
