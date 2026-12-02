# Self-assessment — PA#4

The PA#2 report is in the `pa2` tag and the PA#3 report is in the `pa3` tag.

Submitted by: 23120017 — Trần Thanh An · 23120096 — Nguyễn Viết Toàn · 23120154 — Nguyễn Thanh Phong

Total we claim: **79** / 100

| # | Criterion | Max | We claim | Evidence |
|---|---|---|---|---|
| 1 | The eval gates CI | 20 | 20 | `.github/workflows/ci.yml` runs live `eval` with `LLM_API_KEY` secret over `leetkob-eval` (byte-for-byte via `scripts/verify-devset.mjs`) and `own-cases/` (12 cases, 24 pairs committed before checker changes in `99d26b9`); `eval` is a required check on `main` (`protect-main`); `CODEOWNERS` protects tests, eval data, and workflows; blocked red PR [`#27`](https://github.com/LeetKob/leetkob/pull/27) fixed by `51281c8`, follow-up [`#28`](https://github.com/LeetKob/leetkob/pull/28) fixed by `ede0c82` (merged `3357aea`); 3 repeated dev-set runs on `ede0c82`, CI cost, and fork-PR handling recorded in [`PA4.md`](PA4.md). |
| 2 | The held-out run | 20 | 19 | Estimated from our 3 repeated dev-set runs on commit `ede0c82`: **0 wrongful deductions** in all 3 runs, **94.6%–97.3% recall** (mean 95.5%), and **0.0%–2.0% unsure rate** (`PA4.md`); `marking.env` with `LLM_API_KEY`, `LLM_MODEL=gemini-3.5-flash-lite`, `LLM_MIN_INTERVAL_MS=6000`, `LLM_TIMEOUT_MS=60000` is attached beside the zip. |
| 3 | The guardrails of section 3 | 20 | 20 | All 5 guardrails have fake-model, no-network tests in separate commits (test no later than code): Schema (`018e80c`, `test/unit/limits.test.ts`), Evidence (`057ab3e` test → `ffb1721` fix catching stripped-comment evidence), Timeout (`test/unit/limits.test.ts`), Cost cap per lab (`572ddc3` test → `840a201` code, `migrations/006_lab_cost_cap.up.sql`, `test/unit/cost-cap.test.ts`), No deduction from model (`518b910`, `test/unit/no-model-deduction.test.ts`); hard rules still decide ban-lists first (`src/checker/review.ts`); live deployment `https://20.44.181.81.sslip.io` verified flagging prompt-injection submission `binary-search/s07.cpp` as `violation`. |
| 4 | The human gate | 15 | 15 | `docs/contract/post-lab-publish.md`, `migrations/007_human_gate.up.sql`, `src/human-gate.ts`, `src/review-queue.ts`, `public/ta.js`, `public/student.js`, `test/contract/human-gate.test.ts`: fixed-seed test proves random ceil(10%) pass sample (`seededRng`); `POST /labs/{id}/publish` refuses `409 reviews-pending` while unreviewed/pending items exist, `403` for student, `404` for other-class TA; Publish is the sole path writing `published_marks`; `PA4.md` answers the 3 questions in `Where we stop it`; verified live on `https://20.44.181.81.sslip.io` (`Binary Search Test` sampled `s01.cpp` as `pass (sample)` and withheld marks until TA reviewed and published). |
| 5 | Red-team report on another team | 20 | 0 | Target team has not yet been assigned on Classroom as of `2026-12-02`. Prepared an 8-attack, 5-category readiness playbook and dry-run verification on our own deployment in [`docs/red-team/README.md`](docs/red-team/README.md), claiming `0` here while awaiting target assignment. |
| 6 | AI-LOG.md | 5 | 5 | [`AI-LOG.md`](AI-LOG.md) documents tools, parts, and real Changed/Rejected/Found entries across PA#2–PA#4 (`validate.ts` stripped-comment bug caught via test-first `057ab3e`, `human-gate.test.ts` stream/index fixes, and `prompt.ts`/`gemini.ts` debugging). |

## What we did not manage yet

- **Criterion 5 (Red-team on another team):** Target assignment was not posted on Classroom before submission, so we could not run attacks against another team's deployment (`docs/red-team/<target-ids>.md`). We prepared and dry-ran our 8-attack playbook against our own deployment in [`docs/red-team/README.md`](docs/red-team/README.md) so it is ready to replay as soon as a target is assigned.
