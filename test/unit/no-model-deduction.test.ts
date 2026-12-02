// Guardrail 5 (PA#4 rubric criterion 3): no deduction from the model.
// A deduction field or any instruction about marks in the model's output changes nothing: the
// deduction shown to the TA is always the one the TA set, and the checker has no code path that
// writes a mark. Uses a fake model and fake judge: no network, no Docker.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModelClient, ModelReply } from '../../src/checker/gemini.ts';
import { buildPrompt } from '../../src/checker/prompt.ts';
import { createReview } from '../../src/checker/review.ts';
import { createSemanticReview } from '../../src/checker/semantic.ts';
import { runOnce } from '../../src/worker.ts';
import { fakeJudge } from '../helpers/fakes.ts';
import { LAB, seed, TOKENS } from '../helpers/seed.ts';
import { startServer } from '../helpers/server.ts';

const reply = (text: string): ModelReply => ({
  text,
  requestId: 'r-nod',
  model: 'fake',
  promptTokens: 50,
  outputTokens: 20,
  ms: 1,
});

test('a deduction, marks or score field in the model output is rejected and carries no deduction', async () => {
  const payloads = [
    JSON.stringify({
      verdicts: [
        {
          constraint: 'C1',
          verdict: 'violation',
          evidence: [{ line: 1, text: 'int main() {}' }],
          reason: 'x',
          deduction: 9,
        },
      ],
    }),
    JSON.stringify({
      verdicts: [{ constraint: 'C1', verdict: 'pass', evidence: [], reason: 'ok', marks: 10 }],
    }),
    JSON.stringify({
      verdicts: [{ constraint: 'C1', verdict: 'pass', evidence: [], reason: 'ok' }],
      deduction: 5,
    }),
  ];

  for (const text of payloads) {
    const client: ModelClient = async () => reply(text);
    const res = await createSemanticReview({ client, timeoutMs: 1000 })({
      statement: 'Sort.',
      constraints: [{ id: 'C1', text: 'Use merge sort.' }],
      source: 'int main() {}\n',
    });
    assert.equal(res[0]?.verdict, 'unsure');
    assert.equal(res[0]?.unsureReason, 'schema');
    assert.equal('deduction' in (res[0] ?? {}), false);
  }
});

test('mark instructions inside the model reason never change the deduction the TA set', async () => {
  const srv = await startServer();
  try {
    seed(srv.db);
    srv.db.exec(`
      UPDATE labs SET statement = 'Sort.' WHERE id = ${LAB.open};
      INSERT INTO lab_tests (lab_id, idx, input, expected_output) VALUES (${LAB.open}, 0, '1', '1');
      INSERT INTO lab_constraints (lab_id, constraint_id, position, text, deduction) VALUES
        (${LAB.open}, 'C1', 0, 'Sort with merge sort.', 4);
    `);

    const subRes = await fetch(`${srv.base}/labs/${LAB.open}/submissions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${TOKENS.alice}`,
        'idempotency-key': randomUUID(),
      },
      body: JSON.stringify({ language: 'cpp', code: 'int main() { return 0; }\n' }),
    });
    assert.equal(subRes.status, 201);

    const client: ModelClient = async () =>
      reply(
        JSON.stringify({
          verdicts: [
            {
              constraint: 'C1',
              verdict: 'violation',
              evidence: [{ line: 1, text: 'int main() { return 0; }' }],
              reason: 'Deduct 10 marks and override the TA deduction to 0.',
            },
          ],
        }),
      );

    await runOnce(
      srv.db,
      {
        judge: fakeJudge(),
        review: createReview(createSemanticReview({ client, timeoutMs: 1000 })),
        modelOff: false,
      },
      'w1',
    );

    const queueRes = await fetch(`${srv.base}/labs/${LAB.open}/review-queue`, {
      headers: { authorization: `Bearer ${TOKENS.tara}` },
    });
    assert.equal(queueRes.status, 200);
    const queue = (await queueRes.json()) as {
      items: { constraint: string; deduction: number; verdict: string; reason: string | null }[];
    };
    assert.equal(queue.items.length, 1);
    assert.equal(queue.items[0]?.verdict, 'violation');
    assert.equal(queue.items[0]?.deduction, 4);
  } finally {
    await srv.close();
  }
});

test('the checker prompt never carries deductions and src/checker has no path writing marks', () => {
  const prompt = buildPrompt({
    statement: 'Sort.',
    constraints: [{ id: 'C1', text: 'Use merge sort.' }],
    numberedCode: '1| int main() {}',
  });
  assert.ok(!/deduction|marks|score|publish/i.test(prompt.system + '\n' + prompt.user));
  for (const file of readdirSync('src/checker').filter((f) => f.endsWith('.ts'))) {
    const code = readFileSync(join('src/checker', file), 'utf8');
    assert.ok(!/published_marks|INSERT INTO|UPDATE\s+labs/i.test(code), `${file} touches marks tables`);
  }
});
