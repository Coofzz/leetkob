// Guardrail 4 (PA#4 rubric criterion 3): per-lab cost cap.
// When a lab reaches its model spending cap, hard rules still decide ban-list constraints, the model
// is not called again, remaining semantic constraints become unsure (`cost-cap`), and the TA sees why.
// Uses a fake model client and fake judge: no network, no Docker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { ModelClient, ModelReply } from '../../src/checker/gemini.ts';
import { createReview } from '../../src/checker/review.ts';
import { createSemanticReview } from '../../src/checker/semantic.ts';
import { costUsd } from '../../src/checker/call-log.ts';
import { runOnce } from '../../src/worker.ts';
import { startServer } from '../helpers/server.ts';
import { seed, TOKENS, LAB } from '../helpers/seed.ts';
import { fakeJudge } from '../helpers/fakes.ts';
import type { ReviewBudget } from '../../src/types.ts';

function reply(verdict: 'pass' | 'violation' = 'pass'): ModelReply {
  return {
    text: JSON.stringify({
      verdicts: [
        {
          constraint: 'C2',
          verdict,
          evidence: verdict === 'violation' ? [{ line: 2, text: 'int main() { return 0; }' }] : [],
          reason: 'ok',
        },
      ],
    }),
    requestId: 'r-cap',
    model: 'fake',
    promptTokens: 1000,
    outputTokens: 200, // 0.0008 USD per call at gemini-3.5-flash-lite reference price
    ms: 1,
  };
}

test('checker skips the model once the lab budget is spent, while hard rules still decide ban lists', async () => {
  let calls = 0;
  const client: ModelClient = async () => {
    calls++;
    return reply('pass');
  };
  let spent = 0;
  const capUsd = 0.001;
  const budget: ReviewBudget = {
    canSpend: () => spent < capUsd,
    recordSpend: (usd) => {
      spent += usd;
    },
  };
  const review = createReview(createSemanticReview({ client, timeoutMs: 1000 }));
  const constraints = [
    { id: 'C1', text: 'Do not call `std::sort`.' },
    { id: 'C2', text: 'Implement merge sort yourself.' },
  ];

  const first = await review(
    { statement: 'Sort.', constraints, source: '#include <algorithm>\nint main() { return 0; }\n' },
    { modelOff: false, budget },
  );
  assert.equal(calls, 1);
  assert.equal(first[1]?.verdict, 'pass');
  assert.equal(spent, costUsd(1000, 200)); // 0.0008 < 0.001

  const second = await review(
    { statement: 'Sort.', constraints, source: '#include <algorithm>\nint main() { return 0; }\n' },
    { modelOff: false, budget },
  );
  assert.equal(calls, 2);
  assert.equal(second[1]?.verdict, 'pass');
  assert.ok(spent >= capUsd);

  // Third submission: budget is exhausted. Hard rule still catches std::sort; C2 becomes unsure (cost-cap).
  const third = await review(
    {
      statement: 'Sort.',
      constraints,
      source: '#include <algorithm>\nint main() { int a[1]={1}; std::sort(a, a + 1); }\n',
    },
    { modelOff: false, budget },
  );
  assert.equal(calls, 2, 'model must not be called after cost cap is reached');
  assert.equal(third[0]?.source, 'hard-rule');
  assert.equal(third[0]?.verdict, 'violation');
  assert.equal(third[1]?.verdict, 'unsure');
  assert.equal(third[1]?.unsureReason, 'cost-cap');
  assert.match(third[1]?.reason ?? '', /cost cap/i);
});

test('worker stops calling the model per lab at cap, isolates other labs, and shows cost-cap in the review queue', async () => {
  const srv = await startServer();
  try {
    seed(srv.db);
    srv.db.exec(`
      UPDATE labs SET statement = 'Sort.' WHERE id IN (${LAB.open}, ${LAB.otherClass});
      INSERT INTO lab_tests (lab_id, idx, input, expected_output) VALUES
        (${LAB.open}, 0, '1', '1'),
        (${LAB.otherClass}, 0, '1', '1');
      INSERT INTO lab_constraints (lab_id, constraint_id, position, text, deduction) VALUES
        (${LAB.open}, 'C1', 0, 'Do not call \`std::sort\`.', 3),
        (${LAB.open}, 'C2', 1, 'Implement merge sort yourself.', 4),
        (${LAB.otherClass}, 'C1', 0, 'Do not call \`std::sort\`.', 3),
        (${LAB.otherClass}, 'C2', 1, 'Implement merge sort yourself.', 4);
    `);

    const submit = async (labId: number, token: string, code: string) => {
      const res = await fetch(`${srv.base}/labs/${labId}/submissions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
          'idempotency-key': randomUUID(),
        },
        body: JSON.stringify({ language: 'cpp', code }),
      });
      assert.equal(res.status, 201);
      return ((await res.json()) as { id: number }).id;
    };

    const aliceSub = await submit(LAB.open, TOKENS.alice, 'int main() { return 0; }\n');
    const bobSub = await submit(
      LAB.open,
      TOKENS.bob,
      '#include <algorithm>\nint main() { int a[1]={1}; std::sort(a, a+1); }\n',
    );
    const carolSub = await submit(LAB.otherClass, TOKENS.carol, 'int main() { return 0; }\n');

    let calls = 0;
    const client: ModelClient = async () => {
      calls++;
      return reply('pass');
    };
    const deps = {
      judge: fakeJudge(),
      review: createReview(createSemanticReview({ client, timeoutMs: 1000 })),
      modelOff: false,
      labCostCapUsd: 0.0005, // 1 call (0.0008 USD) puts LAB.open over cap
    };

    assert.equal(await runOnce(srv.db, deps, 'w1'), true); // Alice in LAB.open -> spends 0.0008
    assert.equal(await runOnce(srv.db, deps, 'w1'), true); // Bob in LAB.open -> cap reached!
    assert.equal(await runOnce(srv.db, deps, 'w1'), true); // Carol in LAB.otherClass -> own budget!
    assert.equal(calls, 2, `expected 1 call for lab 1 + 1 call for lab 3, got ${calls}`);

    const aliceC2 = srv.db
      .prepare("SELECT verdict FROM constraint_verdicts WHERE submission_id = ? AND constraint_id = 'C2'")
      .get(aliceSub) as { verdict: string };
    assert.equal(aliceC2.verdict, 'pass');

    const carolC2 = srv.db
      .prepare("SELECT verdict FROM constraint_verdicts WHERE submission_id = ? AND constraint_id = 'C2'")
      .get(carolSub) as { verdict: string };
    assert.equal(carolC2.verdict, 'pass');

    const queueRes = await fetch(`${srv.base}/labs/${LAB.open}/review-queue`, {
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(queueRes.status, 200);
    const queue = (await queueRes.json()) as {
      items: {
        submissionId: number;
        constraint: string;
        verdict: string;
        source: string;
        unsureReason: string | null;
        reason: string | null;
      }[];
    };
    const bobC1 = queue.items.find((i) => i.submissionId === bobSub && i.constraint === 'C1');
    const bobC2 = queue.items.find((i) => i.submissionId === bobSub && i.constraint === 'C2');
    assert.equal(bobC1?.verdict, 'violation');
    assert.equal(bobC1?.source, 'hard-rule');
    assert.equal(bobC2?.verdict, 'unsure');
    assert.equal(bobC2?.unsureReason, 'cost-cap');
    assert.match(bobC2?.reason ?? '', /cost cap/i);
  } finally {
    await srv.close();
  }
});
