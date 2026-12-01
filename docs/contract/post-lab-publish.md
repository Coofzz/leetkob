# Contract — Human Gate (`PUT /labs/{labId}/review-queue/{submissionId}/{constraintId}` and `POST /labs/{labId}/publish`)

Status: PA#4 · Product: LeeTKOB (class project brief §3, §4.3)

The human gate stops a wrong checker verdict from becoming a student's mark. Every `violation`, every
`unsure`, and a random ceil(10%) of `pass` verdicts land in the TA's review queue. The TA records a
review decision for each queued item, and `POST /labs/{labId}/publish` is the only action that turns
those decisions into published marks visible to students.

Contract tests: `test/contract/human-gate.test.ts`; a test name starts with the section it checks.

## 1. Conventions

As in `post-lab-submissions.md` §1, including `Authorization: Bearer <token>` (missing, malformed or
unknown → `401 unauthenticated` with `WWW-Authenticate: Bearer`).

## 2. Errors

| `type` (after `https://leetkob.example/problems/`) | Status | When |
|---|---|---|
| `unauthenticated` | 401 | No `Authorization` header, not `Bearer <token>`, or an unknown token |
| `forbidden` | 403 | The caller is a **student of this lab's class** (§3) |
| `not-found` | 404 | The lab (or queued item) does not exist, an id is invalid, or the caller is not in its class (§3) |
| `invalid-json` | 400 | `PUT`: the request body is not valid JSON |
| `validation` | 400 | `PUT`: invalid `verdict` (`pass` \| `violation`) or `note` |
| `body-too-large` | 413 | `PUT`: body larger than 16 KiB |
| `reviews-pending` | 409 | `POST /publish`: at least one counted submission is still pending or at least one queued item has not been reviewed |
| `already-published` | 409 | Marks for this lab have already been published |
| `internal` | 500 | Our fault; `detail` is a fixed sentence |

## 3. Who may call them

| Caller | Answer |
|---|---|
| A TA of the lab's class, an admin | Allowed (`200` on valid action) |
| A student of the lab's class | `403 forbidden` |
| A TA of another class, a student of another class | `404 not-found`, identical to a missing lab |

Ownership is checked before reading the request body.

## 4. Recording a review decision — `PUT /labs/{labId}/review-queue/{submissionId}/{constraintId}`

Request:

```json
{ "verdict": "pass", "note": "Student implemented merge sort bottom-up." }
```

- `verdict`: required, `"pass"` or `"violation"`.
- `note`: optional string of at most 2000 characters.
- Only items belonging to a counted submission of `labId` may be reviewed; otherwise `404 not-found`.
- If the lab is already published → `409 already-published`.

Response `200 OK`:

```json
{
  "submissionId": 42,
  "constraint": "C1",
  "reviewedVerdict": "pass",
  "reviewedAt": "2026-12-01T15:00:00.000Z",
  "reviewNote": "Student implemented merge sort bottom-up."
}
```

## 5. Publishing marks — `POST /labs/{labId}/publish`

Checks in order:

1. Authentication (§1) → `401`.
2. Lab exists and caller is TA of its class or admin (§3) → `404` / `403`.
3. Lab not yet published → `409 already-published`.
4. Zero counted submissions still pending judging or constraint review (`pendingSubmissions === 0`), and
   every item in `GET /labs/{labId}/review-queue` (every `violation`, every `unsure`, and every sampled
   `pass`) has a non-null `reviewedVerdict` → otherwise `409 reviews-pending`.

On `200 OK`, inside one database transaction:

- For each counted submission of the lab:
  - If `status !== 'accepted'`: `baseMark = 0`, `totalDeduction = 0`, `mark = 0`, `deductions = []`.
  - If `status === 'accepted'`: `baseMark = 10`; each constraint whose final verdict
    (`COALESCE(reviewed_verdict, verdict)`) is `'violation'` applies the TA's `deduction`;
    `mark = max(0, 10 - totalDeduction)`.
- Stores the result in `published_marks` and sets `labs.published_at`.

Response `200 OK`:

```json
{
  "labId": 7,
  "publishedAt": "2026-12-01T15:05:00.000Z",
  "studentCount": 12,
  "marks": [
    {
      "studentId": 1001,
      "submissionId": 42,
      "judgeStatus": "accepted",
      "baseMark": 10,
      "totalDeduction": 3,
      "mark": 7
    }
  ]
}
```

## 6. Change policy

As in `post-lab-submissions.md` §7.
