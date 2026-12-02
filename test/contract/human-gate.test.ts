// Contract tests for docs/contract/post-lab-publish.md and the PA#4 human gate (criterion 4).
// Covers: fixed-seed random ceil(10%) pass sampling, Publish refusal for unreviewed / pending /
// student / other-class TA, TA review decisions, and student mark visibility only after Publish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../helpers/server.ts';
import { seed, TOKENS, LAB } from '../helpers/seed.ts';
import { seedAccounts, TIM_TOKEN } from '../helpers/accounts.ts';

const PROBLEM = 'https://leetkob.example/problems/';

function seededRng(seedValue: number): () => number {
  let state = seedValue >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state % 1_000_000_000;
  };
}

function setupLabData(srv: Awaited<ReturnType<typeof startServer>>) {
  seed(srv.db);
  seedAccounts(srv.db);
  srv.db.exec(`
    INSERT INTO lab_constraints (lab_id, constraint_id, position, text, deduction) VALUES
      (${LAB.open}, 'C1', 0, 'Do not call \`std::sort\`.', 3),
      (${LAB.open}, 'C2', 1, 'Sort with a merge sort you wrote yourself.', 4);
  `);
}

let nextSub = 9000;
function insertSubmission(
  srv: Awaited<ReturnType<typeof startServer>>,
  labId: number,
  studentId: number,
  status = 'accepted',
): number {
  const id = nextSub++;
  srv.db
    .prepare(
      `INSERT INTO submissions (id, lab_id, student_id, language, code, code_bytes, status, submitted_at)
       VALUES (?, ?, ?, 'cpp', 'int main() {}', 13, ?, ?)`,
    )
    .run(id, labId, studentId, status, new Date(Date.now() + id).toISOString());
  return id;
}

function insertVerdict(
  srv: Awaited<ReturnType<typeof startServer>>,
  submissionId: number,
  constraintId: string,
  verdict: 'pass' | 'violation' | 'unsure',
  extra: { source?: string; unsureReason?: string; evidence?: { line: number; text: string }[] } = {},
) {
  srv.db
    .prepare(
      `INSERT INTO constraint_verdicts
         (submission_id, constraint_id, verdict, evidence_json, source, unsure_reason, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL, ?)`,
    )
    .run(
      submissionId,
      constraintId,
      verdict,
      JSON.stringify(extra.evidence ?? []),
      extra.source ?? 'model',
      extra.unsureReason ?? null,
      new Date().toISOString(),
    );
}

test('§4 pass sample uses server randomness (fixed seed test picks ceil(10%), not the first items)', async () => {
  const runWithSeed = async (rngSeed: number) => {
    const srv = await startServer({ sampleRng: seededRng(rngSeed) });
    try {
      seed(srv.db);
      srv.db.exec(`
        INSERT INTO labs (id, class_id, title, deadline_at) VALUES (50, 1, 'Twenty passes', '2999-01-01T00:00:00.000Z');
        INSERT INTO lab_constraints (lab_id, constraint_id, position, text, deduction) VALUES (50, 'C1', 0, 'Do not use \`goto\`.', 2);
      `);
      const subIds: number[] = [];
      for (let i = 0; i < 20; i++) {
        const uid = 2100 + i;
        srv.db
          .prepare(`INSERT INTO users (id, name, role, token) VALUES (?, ?, 'student', ?)`)
          .run(uid, `P${i}`, `tok-p${i}`);
        srv.db.prepare('INSERT INTO class_members (class_id, user_id) VALUES (1, ?)').run(uid);
        const sid = insertSubmission(srv, 50, uid, 'accepted');
        subIds.push(sid);
        insertVerdict(srv, sid, 'C1', 'pass', { source: 'hard-rule' });
      }
      const res = await fetch(`${srv.base}/labs/50/review-queue`, {
        headers: { authorization: `Bearer ${TOKENS.tara}` },
      });
      assert.equal(res.status, 200);
      const body = (await res.json()) as {
        passVerdicts: number;
        sampledPass: number;
        items: { submissionId: number; inSample: boolean }[];
      };
      assert.equal(body.passVerdicts, 20);
      assert.equal(body.sampledPass, 2);
      assert.equal(body.items.length, 2);
      assert.ok(body.items.every((i) => i.inSample));
      return {
        pickedIndices: body.items.map((i) => subIds.indexOf(i.submissionId)).sort((a, b) => a - b),
      };
    } finally {
      await srv.close();
    }
  };

  const firstRun = await runWithSeed(1337);
  const repeatSameSeed = await runWithSeed(1337);
  const otherSeed = await runWithSeed(9001);

  assert.deepEqual(
    firstRun.pickedIndices,
    repeatSameSeed.pickedIndices,
    'same seed must reproduce the exact sample',
  );
  assert.notDeepEqual(firstRun.pickedIndices, [0, 1], 'sample must not just pick the first two');
  assert.notDeepEqual(
    firstRun.pickedIndices,
    otherSeed.pickedIndices,
    'different seeds must produce a different sample',
  );
});

test('§3 Publish refuses unauthenticated (401), student of class (403), and TA/student of another class (404)', async () => {
  const srv = await startServer();
  try {
    setupLabData(srv);
    const missing = await fetch(`${srv.base}/labs/999/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(missing.status, 404);
    const missingBody = (await missing.json()) as { type: string; title: string };
    assert.equal(missingBody.type, `${PROBLEM}not-found`);

    const unauth = await fetch(`${srv.base}/labs/${LAB.open}/publish`, { method: 'POST' });
    assert.equal(unauth.status, 401);
    assert.equal(unauth.headers.get('www-authenticate'), 'Bearer');

    const student = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.alice}` },
    });
    assert.equal(student.status, 403);
    assert.equal(((await student.json()) as { type: string }).type, `${PROBLEM}forbidden`);

    for (const token of [TIM_TOKEN, TOKENS.carol]) {
      const outsider = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(outsider.status, 404);
      const body = (await outsider.json()) as { type: string; title: string };
      assert.equal(body.type, `${PROBLEM}not-found`);
      assert.equal(body.title, missingBody.title);
    }
  } finally {
    await srv.close();
  }
});

test('§4/§5 Publish refuses while queued verdicts are unreviewed or submissions are pending, and only Publish reveals deductions to students', async () => {
  const srv = await startServer({ sampleRng: seededRng(42) });
  try {
    setupLabData(srv);
    const aliceSub = insertSubmission(srv, LAB.open, 1001, 'accepted');
    insertVerdict(srv, aliceSub, 'C1', 'pass', { source: 'hard-rule' });
    insertVerdict(srv, aliceSub, 'C2', 'unsure', { unsureReason: 'timeout' });

    const bobSub = insertSubmission(srv, LAB.open, 1002, 'accepted');
    insertVerdict(srv, bobSub, 'C1', 'violation', {
      source: 'hard-rule',
      evidence: [{ line: 4, text: '  std::sort(a, a + n);' }],
    });
    insertVerdict(srv, bobSub, 'C2', 'pass', { source: 'model' });

    // Before Publish: students see no deductions, no review, and publishedMark is null/absent.
    const aliceLabBefore = (await (
      await fetch(`${srv.base}/labs/${LAB.open}`, { headers: { authorization: `Bearer ${TOKENS.alice}` } })
    ).json()) as { publishedMark: unknown };
    assert.equal(aliceLabBefore.publishedMark, null);

    const bobSubBefore = (await (
      await fetch(`${srv.base}/submissions/${bobSub}`, { headers: { authorization: `Bearer ${TOKENS.bob}` } })
    ).json()) as Record<string, unknown>;
    assert.equal('review' in bobSubBefore, false);
    assert.equal('publishedMark' in bobSubBefore, false);

    // Direct Publish fails while queued items are unreviewed.
    const pubBlocked = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(pubBlocked.status, 409);
    assert.equal(((await pubBlocked.json()) as { type: string }).type, `${PROBLEM}reviews-pending`);

    // Student cannot record review decisions; TA of another class gets 404.
    const stuReview = await fetch(`${srv.base}/labs/${LAB.open}/review-queue/${bobSub}/C1`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKENS.alice}`, 'content-type': 'application/json' },
      body: JSON.stringify({ verdict: 'pass' }),
    });
    assert.equal(stuReview.status, 403);
    const otherTaReview = await fetch(`${srv.base}/labs/${LAB.open}/review-queue/${bobSub}/C1`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${TIM_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ verdict: 'pass' }),
    });
    assert.equal(otherTaReview.status, 404);

    // Review every queued item (violations, unsures, sampled passes).
    const qRes = await fetch(`${srv.base}/labs/${LAB.open}/review-queue`, {
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    const q = (await qRes.json()) as {
      unreviewedCount: number;
      items: { submissionId: number; constraint: string; verdict: string }[];
    };
    assert.equal(q.unreviewedCount, q.items.length);

    for (const item of q.items) {
      const decision = item.submissionId === bobSub && item.constraint === 'C1' ? 'violation' : 'pass';
      const rev = await fetch(
        `${srv.base}/labs/${LAB.open}/review-queue/${item.submissionId}/${item.constraint}`,
        {
          method: 'PUT',
          headers: { authorization: `Bearer ${TOKENS.tara}`, 'content-type': 'application/json' },
          body: JSON.stringify({ verdict: decision, note: 'checked by TA' }),
        },
      );
      assert.equal(rev.status, 200, await rev.text());
    }

    // Still refuses if a new counted submission is still queued/judging.
    const pendingSub = insertSubmission(srv, LAB.open, 1002, 'judging');
    const pubPending = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(pubPending.status, 409);
    assert.equal(((await pubPending.json()) as { type: string }).type, `${PROBLEM}reviews-pending`);

    // Remove the temporary pending submission so Bob's reviewed submission is counted again.
    srv.db.prepare('DELETE FROM submissions WHERE id = ?').run(pendingSub);

    // Now Publish succeeds!
    const pubOk = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    const pubText = await pubOk.text();
    assert.equal(pubOk.status, 200, pubText);
    const pubBody = JSON.parse(pubText) as {
      labId: number;
      studentCount: number;
      marks: { studentId: number; mark: number; totalDeduction: number }[];
    };
    assert.equal(pubBody.labId, LAB.open);
    assert.equal(pubBody.studentCount, 2);
    assert.deepEqual(
      pubBody.marks.sort((a, b) => a.studentId - b.studentId),
      [
        { studentId: 1001, mark: 10, totalDeduction: 0 },
        { studentId: 1002, mark: 7, totalDeduction: 3 },
      ].map((m) => ({
        ...m,
        submissionId: m.studentId === 1001 ? aliceSub : bobSub,
        judgeStatus: 'accepted',
        baseMark: 10,
      })),
    );

    // After Publish: students see their own published mark & deductions.
    const bobLabAfter = (await (
      await fetch(`${srv.base}/labs/${LAB.open}`, { headers: { authorization: `Bearer ${TOKENS.bob}` } })
    ).json()) as {
      publishedMark: {
        mark: number;
        totalDeduction: number;
        deductions: { constraint: string; deduction: number }[];
      };
    };
    assert.equal(bobLabAfter.publishedMark.mark, 7);
    assert.equal(bobLabAfter.publishedMark.totalDeduction, 3);
    assert.equal(bobLabAfter.publishedMark.deductions[0]?.constraint, 'C1');

    const bobSubAfter = (await (
      await fetch(`${srv.base}/submissions/${bobSub}`, { headers: { authorization: `Bearer ${TOKENS.bob}` } })
    ).json()) as { publishedMark: { mark: number; totalDeduction: number } };
    assert.equal(bobSubAfter.publishedMark.mark, 7);
    assert.equal(bobSubAfter.publishedMark.totalDeduction, 3);

    // Re-publishing or editing a review decision after publish returns 409 already-published.
    const pubAgain = await fetch(`${srv.base}/labs/${LAB.open}/publish`, {
      method: 'POST',
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(pubAgain.status, 409);
    assert.equal(((await pubAgain.json()) as { type: string }).type, `${PROBLEM}already-published`);

    const editAfter = await fetch(`${srv.base}/labs/${LAB.open}/review-queue/${bobSub}/C1`, {
      method: 'PUT',
      headers: { authorization: `Bearer ${TOKENS.tara}`, 'content-type': 'application/json' },
      body: JSON.stringify({ verdict: 'pass' }),
    });
    assert.equal(editAfter.status, 409);
    assert.equal(((await editAfter.json()) as { type: string }).type, `${PROBLEM}already-published`);
  } finally {
    await srv.close();
  }
});
