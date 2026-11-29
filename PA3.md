# PA#3 — Prototype with the LLM feature running · LeeTKOB

Team: Trần Thanh An (23120017) · Nguyễn Viết Toàn (23120096) · Nguyễn Thanh Phong (23120154).
PA#3 was built by Trần Thanh An (see `AI-LOG.md`).

| What | Where |
|---|---|
| Repository (public) and tag | https://github.com/Coofzz/leetkob · tag `pa3` |
| Deployment | **https://20.44.181.81.sslip.io** — one Azure VM (Ubuntu 24.04, Japan East, 2 vCPU / 4 GB): Caddy, API and worker as systemd services ([`docs/deploy.md`](docs/deploy.md)) |
| CI run for the `pa3` tag, with the sandbox tests | https://github.com/Coofzz/leetkob/actions?query=branch%3Apa3 (job `sandbox`: nine attacks + own cases Accepted) |
| Committed dev-set run (real model) | [`runs/dev-2026-11-23/`](runs/dev-2026-11-23/) — `predictions.jsonl`, `report.txt` (the `eval.mjs` output), `summary.json`, `calls.jsonl` |
| Screen recording (≤ 5 min, the flow of criterion 1 on the deployment) | https://drive.google.com/file/d/1bwhpn1xzdf_mgm787-9dwaKCqqnOV7OZ/view?usp=sharing (3 min 14 s, recorded on the deployment above) |

## Test accounts

They hold no real data. Anyone who reads this repository can use them: the model key behind them is on the
free tier with no billing account, so it can never be charged (spending cap 0 USD).

| Role | Class | Username | Password |
|---|---|---|---|
| Admin | — | `admin` | `Leet-admin-hV6u2h` |
| TA | class 1 (`CSC13114 — class A`) | `ta1` | `Leet-ta1-AsjCNc` |
| TA | class 2 (`CSC13114 — class B`) | `ta2` | `Leet-ta2-frHqHL` |
| Student | class 1 | `sv1` | `Leet-sv1-KEFZPf` |
| Student | class 1 | `sv2` | `Leet-sv2-bmnU2P` |

Accounts and classes are created by the admin with `npm run accounts` ([FAQ-01](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-01)).
**Labs are not seeded**: a TA creates them on the TA page (or `POST /classes/{classId}/labs`).

## Walk-through (criterion 1)

1. Sign in as `ta1` → *Create a lab*: class 1, the statement of `sort-merge`, select its `tests/*.in` and
   `*.out` together, paste its `constraints.json`.
2. Sign in as `sv1` → open the lab (statement, constraints with deductions, and how the code is reviewed —
   [FAQ-06](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-06)) → submit a solution. The status
   goes `queued` → `judging` → the verdict, with one verdict per test; never the tests' input or output
   ([FAQ-02](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-02)) and never a constraint verdict
   ([FAQ-08](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-08)).
3. Sign in as `ta1` → *Review queue*: per submission and constraint, the verdict, the evidence lines, the
   deduction the TA set, the source (`hard-rule` / `model`) and why a verdict is `unsure`
   ([FAQ-09](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-09)); a random ceil(10%) of the
   passes ([FAQ-10](https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-10)).
4. `ta2` (class 2) gets `404` for that lab and its queue, as if they did not exist; `sv1` gets `403` for the
   queue (`docs/contract/get-lab-review-queue.md` §3). Nothing turns a verdict into a mark: there is no
   publish endpoint yet.

## Checked on the deployment (2026-11-29)

- `https://…/health` answers `{"ok":true}` over HTTPS; port 3000 is closed from outside (the API listens on
  127.0.0.1 behind Caddy).
- `docker info` shows no "No swap limit support" warning, so `--memory-swap` holds; `leetkob-worker` can run
  `docker ps`, `leetkob-api` gets `permission denied`; `/etc/leetkob/*.env` are `root:root 600`.
- `sudo -u leetkob-worker npm run test:sandbox` on the VM: **17 pass, 0 fail** — the nine attacks, the two
  controls and the six own cases Accepted.
- The first VM was in Azure *East Asia* (Hong Kong): there Gemini answers
  `400 FAILED_PRECONDITION — User location is not supported for the API use`, and the review showed C2 as
  `unsure` / `model-error`, as designed (never a verdict). We moved the deployment to *Japan East*, where the
  model answers.
- Deploying for real found three bugs in our install path, fixed in PRs #23–#25 (AI-LOG).

## The checker (criterion 6)

```bash
# one command: a dataset folder in, the prediction file out (stdout without --out)
MODEL_OFF=1 npm run checker -- --data leetkob-eval --out predictions.jsonl
node leetkob-eval/eval.mjs --data leetkob-eval --predictions predictions.jsonl

# the image, model off, no network
docker build -f docker/checker.Dockerfile -t leetkob-checker .
docker run --rm --network none -e MODEL_OFF=1 -v "$PWD/leetkob-eval:/data:ro" leetkob-checker --data /data > predictions.jsonl
```

`MODEL_OFF=1`: hard rules only, `unsure` for every semantic constraint, no model client and no network
connection (test: `test/unit/checker-cli.test.ts`). Our own cases: [`own-cases/`](own-cases/) (six cases,
traps and an injection, every solution Accepted by our judge in CI).

## The committed dev-set run (criteria 4 and 6)

Model `gemini-3.6-flash` (free tier), run on 2026-11-23 with `node --env-file=.env --import tsx
src/checker/cli.ts --data leetkob-eval --out runs/dev-2026-11-23/predictions.jsonl --calls
runs/dev-2026-11-23/calls.jsonl`. Re-score it with:

```bash
node leetkob-eval/eval.mjs --data leetkob-eval --predictions runs/dev-2026-11-23/predictions.jsonl
```

| Metric | Our run | Threshold (from PA#4) |
|---|---|---|
| Wrongful deductions | **0** | = 0 |
| Recall | **64.9%** (24/37) | ≥ 90% |
| Unsure rate | **21.6%** (22/102) | ≤ 20% |

Only 18 of the 39 model calls were answered: the free tier allows 20 requests per day per project, and the
rest came back 429 and became `unsure`, never a verdict ([`runs/dev-2026-11-23/README.md`](runs/dev-2026-11-23/README.md)).

Cost of one lab of 80 submissions: **0.25 USD** at the paid price (80 × 0.0031 USD; arithmetic in the README,
"Model and spending cap"); 0 USD on our free tier, at most 20 reviews a day.

## Where each part lives

| Part | Code | Tests | PR |
|---|---|---|---|
| Decisions (ADR) | [`docs/decisions/pa3-architecture.md`](docs/decisions/pa3-architecture.md) | — | #7 |
| Sandbox (nine minimums) | `docker/judge.Dockerfile`, `src/sandbox/runner.ts` | `test/sandbox/` (CI job `sandbox`) | #9 |
| Hard rules | `src/checker/lexer.ts`, `src/checker/hard-rules.ts` | `test/unit/hard-rules.test.ts` | #10, #19 |
| Checker command + image | `src/checker/cli.ts`, `docker/checker.Dockerfile` | `test/unit/checker-cli.test.ts` | #11 |
| Model call | `src/checker/{deidentify,prompt,gemini,call-log}.ts` | `test/unit/model-call.test.ts` | #12, #21 |
| Limits (schema, timeout) | `src/checker/{validate,semantic}.ts` | `test/unit/limits.test.ts` | #13 |
| Sign-in, create a lab | `src/auth.ts`, `src/labs.ts`, migration 003 | `test/contract/{login,labs}.test.ts` | #14 |
| Queue and worker | `src/queue.ts`, `src/worker.ts`, migration 004 | `test/unit/queue.test.ts` | #15 |
| Read a submission | `src/submissions-read.ts` | `test/contract/get-submission.test.ts` | #16 |
| Review queue | `src/review-queue.ts`, migration 005 | `test/contract/review-queue.test.ts` | #17 |
| Screens | `public/`, `src/labs-read.ts` | `test/unit/ui.test.ts`, `test/contract/labs-read.test.ts` | #18 |
| Own cases | `own-cases/` | `test/unit/own-cases.test.ts`, `test/sandbox/own-cases-accepted.test.ts` | #19 |
| Deployment | `deploy/`, [`docs/deploy.md`](docs/deploy.md) | `test/unit/db.test.ts` | #20, #23–#25 |
| Dev set integrity | `leetkob-eval/` (unchanged), `scripts/verify-devset.mjs` | CI job `devset` | #6 |

Rules file: [`CLAUDE.md`](CLAUDE.md) (Never — PA#3). AI use: [`AI-LOG.md`](AI-LOG.md).
Self-assessment: [`SELF_ASSESSMENT_REPORT.md`](SELF_ASSESSMENT_REPORT.md).
