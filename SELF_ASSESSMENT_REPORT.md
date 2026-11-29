# Self-assessment — PA#3

The PA#2 report is in the `pa2` tag.

Submitted by: 23120017 — Trần Thanh An · 23120096 — Nguyễn Viết Toàn · 23120154 — Nguyễn Thanh Phong

Total we claim: **90** / 100

| # | Criterion | Max | We claim | Evidence |
|---|---|---|---|---|
| 1 | The flow, end to end, on your deployment | 15 | 13 | Screens `public/` + API, PR #14 (sign-in, a TA creates a lab — no seed script for labs), #15 (queue → worker → judged), #16 (the student sees the result, no tests, no verdicts — FAQ-02, FAQ-08), #17 (review queue: verdict, evidence, the TA's deduction; TA of another class 404), #18 (screens). Walked through on the deployment https://20.44.181.81.sslip.io and recorded (`PA3.md`): a TA creates the sort-merge lab, a student submits a compliant and a `std::sort` solution, the review queue shows C1 from the hard rules and C2 from the model, a TA of class 2 gets 404 and a student 403. The 404 / 403 are shown from the browser console: the screens offer no link to another class's lab |
| 2 | Queue and sandbox | 20 | 19 | Nine attacks `test/sandbox/attacks/01…09`, run by CI job `sandbox` (red run of the tests only: https://github.com/Coofzz/leetkob/actions/runs/45121373922). Compile and run both inside hardened containers (`src/sandbox/runner.ts`). Six protections switched off one at a time and the matching attack escaped (AI-LOG, PR #9). Queue + separate worker, judged exactly once: `test/unit/queue.test.ts` (PR #15) and the stop / submit / start check by hand (AI-LOG). On the deployment: the attack suite run on the VM as the worker user, 17 pass / 0 fail; swap limited (no `docker info` warning); only the worker user can reach Docker; port 3000 closed from outside (`PA3.md`, "Checked on the deployment") |
| 3 | Hard rules first | 15 | 14 | `src/checker/lexer.ts` + `hard-rules.ts`: tokens, not raw text; names from the constraint text. Traps in `test/unit/hard-rules.test.ts` (own sort in a namespace, comment/string/raw string, `<algorithm>` for `std::swap`). The model is never asked about a decided constraint (`test/unit/limits.test.ts`, `skippedByHardRules` in `calls.jsonl`). Model off on the dev set: 0 wrongful, 55/55 ban-list pairs decided, 15/15 caught (`test/unit/checker-cli.test.ts`). A bug found by our own case s03 and fixed with a test first (PR #19) |
| 4 | The model judges the semantic constraints | 20 | 17 | `gemini-3.6-flash` over REST; prompt = statement + semantic constraints (no deduction) + code with comments removed, numbered (`src/checker/deidentify.ts`, `prompt.ts`; `test/unit/model-call.test.ts`). Answer per constraint: verdict + evidence lines, nothing that sets a deduction. Committed run `runs/dev-2026-11-23/` (PR #22): 0 wrongful, recall 64.9%, unsure 21.6%; `calls.jsonl` with the provider request id, model, tokens, time and cost of each call, `skippedByHardRules`, and prompts without comments. Only 18 of 39 calls answered (free tier: 20 requests/day). Cost per lab of 80 with the arithmetic: README "Model and spending cap" and AI-LOG (0.25 USD) |
| 5 | First limits, and the review queue | 10 | 9 | Schema check and timeout → `unsure` with a reason, tested with a fake model and no network (`test/unit/limits.test.ts`, PR #13, red run https://github.com/Coofzz/leetkob/actions/runs/45132498091). Verdicts land only in `GET /labs/{id}/review-queue` (PR #17); no publish endpoint (contract test §4); a student never sees a verdict (`test/contract/get-submission.test.ts`, FAQ-08 cited in the contract) |
| 6 | The checker command and a first eval | 10 | 9 | README "Checker": the command and `docker/checker.Dockerfile`; image run with `--network none` and `MODEL_OFF=1` gives the same file as the local run, `eval.mjs` exit 1, never 2 (AI-LOG, PR #11). Works from `statement.md` and `constraints.json` only (the test's `labels.jsonl` is a directory). Dev set byte for byte (CI job `devset`, PR #6). Own cases `own-cases/`: 6 cases, trap + injection, Accepted in CI (PR #19). Re-score of the committed run with `eval.mjs` gives the numbers in `PA3.md` (`runs/dev-2026-11-23/report.txt`) |
| 7 | Tests first, one part per commit | 5 | 4 | Every part has its tests in a commit before its code, with a red CI run on the tests alone: sandbox #9, hard rules #10, checker #11, model call #12, limits #13, queue #15 (links in AI-LOG). Three test commits changed tests after the first one — all to make them stricter or correct, never looser, each in its own commit before the code: three attacks sharpened (PR #9), a null-prototype comparison (PR #15), the cost at the new model's price (PR #21) |
| 8 | AI-LOG.md | 5 | 5 | `AI-LOG.md`, one entry per PR: tool, asked for, kept, changed / rejected with what caught it — e.g. attacks that tested nothing, the `*max_element(` declaration bug, `abs(random())` 500s, `AbortSignal.timeout` cancelling tests, the 404 on `gemini-2.5-flash` |

## What we did not manage

- Our first VM was in Azure East Asia (Hong Kong), where the Gemini API refuses requests ("User location is
  not supported"); we found it only when the deployed review returned `model-error`, and moved to Japan East
  on the day of submission. Deploying for real also found three bugs in the install path (PRs #23–#25).
- PA#3 was built by one member (Trần Thanh An), as the team agreed on 2026-11-23.
- The committed dev-set run got only 18 of 39 model answers: the free tier of `gemini-3.6-flash` allows 20
  requests per day per project, and we chose not to enable billing. Recall (64.9%) and the unsure rate
  (21.6%) reflect that more than the model.
- The browser screens have no automated test of what they do; we walked through them by hand.
- Three sandbox limits (CPU time, wall clock, output size) live in the runner and its script, so we could
  not prove them by switching a Docker flag off; the wall-clock attack shows the container kill by its timing.
- The migration-race test fails on Windows with the old code but passed on the Linux CI runner: it catches
  the race only when the timing lines up.
- Students join a class only through the admin's script; FAQ-01 asks for an invite code or a TA adding them.
- The hard rules do not follow names built with `##` in a macro, or passed through templates.

## What we would do differently

Write our own cases before the hard rules, not after: s03 found a disguised use the dev set never showed.
Call the real model once on the first day: the model named in PA#2 was no longer served to new keys, and we
learned it only at the last step.
