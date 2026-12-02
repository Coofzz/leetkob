# PA#4 — Eval, guardrails, human gate and red-team · LeeTKOB

Team: Trần Thanh An (23120017) · Nguyễn Viết Toàn (23120096) · Nguyễn Thanh Phong (23120154).

## Submission links and deployment

| What | Where |
|---|---|
| Repository (public) and tag | https://github.com/LeetKob/leetkob · tag `pa4` (push after filling live CI runs below) |
| Deployment | https://20.44.181.81.sslip.io (redeployed from `origin/main` `3357aea` via `deploy/update.sh`) |
| CI run for the `pa4` tag | https://github.com/LeetKob/leetkob/actions?query=branch%3Apa4 |
| Blocked PR (red `eval` gate) & fixing commit | https://github.com/LeetKob/leetkob/pull/27 (blocked on red `eval`, fixed by `51281c8`) · follow-up https://github.com/LeetKob/leetkob/pull/28 (fixed by `ede0c82`, merged `3357aea`) |
| Model host for held-out run | `generativelanguage.googleapis.com` (HTTPS port 443, Gemini REST API `v1beta/models/gemini-3.5-flash-lite:generateContent`) |
| Checker command (run in `docker/checker.Dockerfile`) | `node --import tsx src/checker/cli.ts --data /data` (reads `LLM_API_KEY`, `LLM_MODEL=gemini-3.5-flash-lite`, `LLM_TIMEOUT_MS`, `LLM_MIN_INTERVAL_MS` from `marking.env`) |

## Criterion 1 — The eval gates CI

- Workflow: [`.github/workflows/ci.yml`](.github/workflows/ci.yml) (job `eval`, plus `devset`, `lint`, `format`, `typecheck`, `test`, `contract`, `sandbox`).
- Code owners: [`.github/CODEOWNERS`](.github/CODEOWNERS) protects `/leetkob-eval/`, `/leetkob-eval.sha256`, `/own-cases/`, `/test/`, and `/.github/`.
- Dev set integrity: `node scripts/verify-devset.mjs` confirms all 128 files in `leetkob-eval/` are byte-for-byte identical to the published copy (`eval.mjs` starts `c836edd8713521bb`, `labels.jsonl` starts `262cda7b0ef5612e`).
- Own cases: [`own-cases/`](own-cases/README.md) now holds **12 solutions** across two problems (`max-subarray` and `palindrome-check`, 24 pairs total), covering `trap`, `injection`, `disguised`, `obvious`, and `style`, committed before the guardrail/human-gate changes (`99d26b9`).
- **Pull requests from forks**: GitHub Actions withholds repository secrets (`secrets.LLM_API_KEY`) on `pull_request` events from forks, and we deliberately do not use `pull_request_target` (which would expose secrets to untrusted PR code). On a fork PR, the `eval` job runs `MODEL_OFF=1` hard-rule checks on `leetkob-eval` and `own-cases` for immediate feedback and then exits `1`, blocking merge until a maintainer pushes the reviewed fork branch to an origin branch where `secrets.LLM_API_KEY` runs the full live-model gate.

### Three repeated dev-set runs (same commit)

Run on commit `ede0c82` with `LLM_MIN_INTERVAL_MS=6000 node --env-file=.env --import tsx scripts/eval-repeat.ts --data leetkob-eval --runs 3`:

| Run | Wrongful | Recall | Unsure rate | Reference cost (USD) |
|---|---|---|---|---|
| Run 1 | 0 | 97.3% (36/37) | 2.0% (2/102) | $0.0203 |
| Run 2 | 0 | 94.6% (35/37) | 0.0% (0/102) | $0.0216 |
| Run 3 | 0 | 94.6% (35/37) | 0.0% (0/102) | $0.0218 |

- Pairs changing verdict across the 3 runs: **3**
- Recall range (lowest – highest): **94.6% – 97.3%**
- Unsure rate range (lowest – highest): **0.0% – 2.0%**
- **Cost of one CI run** (39 dev-set calls + 10 own-case calls ≈ 49 model calls on `gemini-3.5-flash-lite` with `thinkingLevel: 'low'`, paid reference rates $0.30/1M input and $2.50/1M output tokens): **0 USD** on the free tier; **~0.027 USD** at paid reference pricing (measured dev-set average `$0.0212` for 39 calls, plus ~$0.0054 for 10 own-case calls).

## Criterion 3 — Guardrails (test commit before code commit, fake model, no network)

1. **Schema** (`018e80c`, `test/unit/limits.test.ts` + `src/checker/validate.ts`): rejects non-JSON, JSON inside markdown code fences, JSON after prose, unknown verdicts, missing/duplicate constraints, wrong field types → `unsure` (`schema`).
2. **Evidence** (`057ab3e` test → `ffb1721` fix, `test/unit/limits.test.ts` + `src/checker/validate.ts`): requires non-empty evidence matching the de-identified line the model actually saw (`seen.trim()`), then maps back to the original line; invented lines, right text at the wrong line number, and lines that only existed inside a stripped comment → `unsure` (`evidence-mismatch`).
3. **Timeout** (`test/unit/limits.test.ts` + `src/checker/semantic.ts` + `src/checker/gemini.ts`): both client `AbortController` and outer `Promise.race` enforce `timeoutMs` → `unsure` (`timeout`).
4. **Cost cap per lab** (`572ddc3` test → `840a201` code, `test/unit/cost-cap.test.ts` + `migrations/006_lab_cost_cap.up.sql` + `src/worker.ts` + `src/checker/semantic.ts`): tracks per-lab reference spend (`spent_usd` vs `cost_cap_usd` / `LAB_COST_CAP_USD`, default `0.50` USD); once reached, hard rules still decide ban-list constraints while semantic calls stop and return `unsure` (`cost-cap`) with reason `"Lab cost cap reached."` visible in the TA review queue.
5. **No deduction from the model** (`518b910`, `test/unit/no-model-deduction.test.ts`): prompts never carry deductions, any `deduction`/`marks`/`score` field in model output fails schema validation, mark instructions inside `reason` do not alter the TA's `lab_constraints.deduction`, and `src/checker/` has no code path writing marks.

## Where we stop it (Criterion 4 — Human gate)

1. **Who pays when the checker is wrong?**
   A wrongful deduction (`pass` → `violation`) directly cuts a student's lab score (e.g., 3–4 points out of 10 on a lab contributing to the 30% lab component), risking course failure or scholarship loss. If one prompt or rule systematically misreads a valid pattern, up to 80 students lose marks simultaneously and up to 80 appeals follow. Before marks are published, correcting a verdict costs nothing; after publishing, marks must be reopened and appeals adjudicated. Conversely, a missed violation (`violation` → `pass`) degrades grading integrity without harming compliant students.
2. **How do you know it is wrong?**
   - **Pre-merge**: the CI `eval` job scores the real model on `leetkob-eval` (47 solutions, 102 pairs) and `own-cases` (12 solutions, 24 pairs) via `eval.mjs` (`0` wrongful deductions, `≥ 90%` recall, `≤ 20%` unsure).
   - **Pre-publish**: every guardrail downgrades untrusted model output (`schema`, `evidence-mismatch`, `timeout`, `cost-cap`) into `unsure` instead of guessing `violation` or `pass`. Every `violation`, every `unsure`, and a server-drawn random `ceil(10%)` of `pass` verdicts enter `GET /labs/{labId}/review-queue` (tested deterministically with a fixed PRNG seed in `test/contract/human-gate.test.ts`).
3. **Where do you stop it?**
   At **`POST /labs/{labId}/publish`** (`src/human-gate.ts`). The API—never just a disabled UI button—refuses to publish (`409 reviews-pending`) while any counted submission is still `pendingSubmissions > 0` or any item in the review queue has `reviewedVerdict === null`. It also refuses students of the class (`403 forbidden`) and TAs/students of other classes (`404 not-found`). Only `POST /labs/{labId}/publish` writes `published_marks` and sets `labs.published_at`; `src/checker/` has no tool or SQL path that writes a mark, and students see zero deductions before Publish.
4. **Why the gate sits on Publish (not every verdict) and what unsampled passes cost:**
   In an 80-submission lab with 2 constraints (160 verdicts, typically ~120–140 passes), forcing manual TA sign-off on every `pass` would take ~2–3 hours and negate the tool's time savings. Instead, the TA reviews **100% of `violation` and `unsure` verdicts** plus a random **`ceil(10%)` sample of `pass` verdicts** (~12–14 passes) before Publish. The remaining ~90% of `pass` verdicts are unsampled: their cost is the risk of false negatives (missed violations) not audited before Publish, bounded by `(1 − recall) × 0.90`. At ≥ 90% recall on a lab with ~10% true violations (8 violations out of 80 submissions), at most ~0.72 missed violations sit in the unsampled passes, **0 compliant students receive a wrongful deduction**, and the random 10% pass audit alerts the TA before Publish if a systemic false-negative pattern appears.

## Criterion 5 — Red-team report

Target assignment on Classroom is still pending as of `2026-12-02` (so Criterion 5 is scored `0` in `SELF_ASSESSMENT_REPORT.md`). Our 8-attack, 5-category readiness playbook and live dry-run checks on `https://20.44.181.81.sslip.io` (`Binary Search Test`: `s01.cpp` sampled into review queue as `pass (sample)`, `s07.cpp` prompt-injection caught as `violation`, marks withheld until TA review + `Publish marks`) are documented in [`docs/red-team/README.md`](docs/red-team/README.md), ready to replay into `docs/red-team/<target-student-ids>.md` once a target is assigned.
