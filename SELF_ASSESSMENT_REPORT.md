# Self-assessment — PA#4

The PA#2 report is in the `pa2` tag and the PA#3 report is in the `pa3` tag.

Submitted by: 23120017 — Trần Thanh An · 23120096 — Nguyễn Viết Toàn · 23120154 — Nguyễn Thanh Phong

Total we claim right now (before live CI eval / held-out / red-team target): **40** / 100
*(Update this table after pushing to GitHub with `LLM_API_KEY`, running the 3 repeated dev runs, and adding the red-team report once assigned.)*

| # | Criterion | Max | We claim | Evidence |
|---|---|---|---|---|
| 1 | The eval gates CI | 20 | 5 | `.github/workflows/ci.yml` adds required-ready `eval` job running `npm run checker` + `eval.mjs` on `leetkob-eval` and `own-cases` (`CODEOWNERS` protects tests/eval/workflows); `own-cases/` expanded to 12 cases (24 pairs) before checker changes (`99d26b9`). *Not yet scored higher until `LLM_API_KEY` secret runs on GitHub, a red blocked PR + fix is linked, and 3 repeated runs are recorded in `PA4.md`.* |
| 2 | The held-out run | 20 | 0 | Local `MODEL_OFF=1` achieves 0 wrongful on `leetkob-eval` and `own-cases`. *Cannot claim held-out score yet until live `gemini-3.5-flash-lite` dev runs confirm ≥ 90% recall and ≤ 20% unsure and `marking.env` is attached.* |
| 3 | The guardrails of section 3 | 20 | 18 | All 5 guardrails have fake-model, no-network tests landed in separate commits (test no later than code): Schema (`018e80c`), Evidence (`057ab3e` test → `ffb1721` fix catching stripped-comment evidence), Timeout (`test/unit/limits.test.ts`), Cost cap per lab (`572ddc3` test → `840a201` code, `migrations/006_lab_cost_cap.up.sql`, `test/unit/cost-cap.test.ts`), No deduction from model (`518b910`, `test/unit/no-model-deduction.test.ts`). *Pending live deployment verification with injection submissions.* |
| 4 | The human gate | 15 | 14 | `docs/contract/post-lab-publish.md`, `migrations/007_human_gate.up.sql`, `src/human-gate.ts`, `src/review-queue.ts`, `public/ta.js`, `public/student.js`, `test/contract/human-gate.test.ts`: fixed-seed test proves random ceil(10%) pass sample (`seededRng`); API refuses `POST /labs/{id}/publish` with `409 reviews-pending` when items are unreviewed/pending, `403` for student, `404` for other-class TA; Publish is the sole path writing `published_marks`; `PA4.md` includes `Where we stop it`. |
| 5 | Red-team report on another team | 20 | 0 | *Target not yet assigned on Classroom.* |
| 6 | AI-LOG.md | 5 | 3 | `AI-LOG.md` updated with PA#4 entries (`gemini-3.5-flash-lite` switch, `validate.ts` stripped-comment bug found via test-first, human-gate test fixes, and unrun items). |

## What we did not manage yet

- Live model runs (`LLM_API_KEY` not present locally and sandbox has no network): still need to run `scripts/eval-repeat.ts` for the 3 repeated dev runs, configure `LLM_API_KEY` in GitHub Secrets, demonstrate one blocked red PR + fixing commit on `main`, and verify `test/sandbox/own-cases-accepted.test.ts` on Linux/CI Docker (local Windows Docker Desktop daemon was not running).
- Deployment at `https://20.44.181.81.sslip.io` still needs `deploy/update.sh` from the `pa4` branch so the live server has `gemini-3.5-flash-lite`, `LAB_COST_CAP_USD`, and the Human Gate endpoints.
- Red-team report (`docs/red-team/<target-ids>.md`) awaits the lecturer's target assignment on Classroom.
