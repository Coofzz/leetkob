// GET /labs/{labId}/review-queue — implements docs/contract/get-lab-review-queue.md.
// Also exports shared staff-access and queue-loading helpers for src/human-gate.ts.
import { randomInt } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { Router, type Request, type Response } from 'express';
import { bearer, type Caller } from './auth.ts';
import { sendProblem } from './problem.ts';

interface VerdictRow {
  submission_id: number;
  student_id: number;
  student_name: string;
  constraint_id: string;
  text: string;
  deduction: number;
  verdict: 'pass' | 'violation' | 'unsure';
  source: string;
  evidence_json: string;
  unsure_reason: string | null;
  reason: string | null;
  sample_rank: number;
  position: number;
  reviewed_verdict: 'pass' | 'violation' | null;
  reviewed_at: string | null;
  review_note: string | null;
}

export interface QueueItem {
  submissionId: number;
  studentId: number;
  studentName: string;
  constraint: string;
  text: string;
  deduction: number;
  verdict: 'pass' | 'violation' | 'unsure';
  source: string;
  evidence: unknown;
  unsureReason: string | null;
  reason: string | null;
  inSample: boolean;
  reviewedVerdict: 'pass' | 'violation' | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}

export interface LabQueueSnapshot {
  labId: number;
  publishedAt: string | null;
  counted: { id: number; studentId: number; status: string; reviewed: number }[];
  pendingSubmissions: number;
  passVerdicts: number;
  sampledPass: number;
  unreviewedCount: number;
  items: QueueItem[];
}

export type SampleRng = () => number;

const defaultSampleRng: SampleRng = () => randomInt(0, 1_000_000_000);

// "Counted": each student's latest submission to the lab (FAQ-02).
export const COUNTED_SQL = `
  SELECT s.id, s.student_id, s.status FROM submissions s
   WHERE s.lab_id = ?
     AND s.id = (SELECT MAX(s2.id) FROM submissions s2 WHERE s2.lab_id = s.lab_id AND s2.student_id = s.student_id)`;

export interface LabStaffRow {
  id: number;
  class_id: number;
  published_at: string | null;
}

/**
 * Checks staff access for a lab route. Sends 404 for unknown/non-member callers and 403 for students
 * of the lab's class, matching docs/contract/get-lab-review-queue.md §3 and post-lab-publish.md §3.
 */
export function loadLabForStaff(
  db: DatabaseSync,
  rawLabId: string,
  caller: Caller,
  res: Response,
  forbiddenMessage: string,
): LabStaffRow | null {
  const id = /^[1-9][0-9]{0,15}$/.test(rawLabId) ? Number(rawLabId) : null;
  const lab = id
    ? (db.prepare('SELECT id, class_id, published_at FROM labs WHERE id = ?').get(id) as
        LabStaffRow | undefined)
    : undefined;
  const inClass =
    lab !== undefined &&
    db
      .prepare('SELECT 1 FROM class_members WHERE class_id = ? AND user_id = ?')
      .get(lab.class_id, caller.id) !== undefined;
  if (!lab || (caller.role !== 'admin' && !inClass)) {
    sendProblem(res, 'not-found', `Lab ${rawLabId} does not exist.`);
    return null;
  }
  if (caller.role === 'student') {
    sendProblem(res, 'forbidden', forbiddenMessage);
    return null;
  }
  return lab;
}

/**
 * Assigns a random sample rank once to any unranked verdict in the lab, then computes the queue
 * (every violation, every unsure, and ceil(10%) of pass verdicts).
 */
export function loadLabQueue(
  db: DatabaseSync,
  labId: number,
  publishedAt: string | null,
  sampleRng: SampleRng = defaultSampleRng,
): LabQueueSnapshot {
  const unranked = db
    .prepare(
      `SELECT v.submission_id, v.constraint_id
         FROM constraint_verdicts v
         JOIN submissions s ON s.id = v.submission_id
        WHERE s.lab_id = ? AND v.sample_rank IS NULL
        ORDER BY v.submission_id, v.constraint_id`,
    )
    .all(labId) as { submission_id: number; constraint_id: string }[];
  if (unranked.length > 0) {
    const setRank = db.prepare(
      'UPDATE constraint_verdicts SET sample_rank = ? WHERE submission_id = ? AND constraint_id = ? AND sample_rank IS NULL',
    );
    db.exec('BEGIN IMMEDIATE');
    try {
      for (const row of unranked) setRank.run(sampleRng(), row.submission_id, row.constraint_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  const counted = db
    .prepare(
      `SELECT c.id, c.student_id, c.status,
              EXISTS (SELECT 1 FROM constraint_verdicts v WHERE v.submission_id = c.id) AS reviewed
         FROM (${COUNTED_SQL}) c`,
    )
    .all(labId) as { id: number; student_id: number; status: string; reviewed: number }[];
  const hasConstraints =
    Number(
      (db.prepare('SELECT COUNT(*) AS n FROM lab_constraints WHERE lab_id = ?').get(labId) as { n: number })
        .n,
    ) > 0;
  const pendingSubmissions = counted.filter(
    (c) =>
      c.status === 'queued' ||
      c.status === 'judging' ||
      (c.status === 'accepted' && hasConstraints && !c.reviewed),
  ).length;

  const rows = db
    .prepare(
      `SELECT v.submission_id, c.student_id, u.name AS student_name, v.constraint_id, k.text, k.deduction,
              v.verdict, v.source, v.evidence_json, v.unsure_reason, v.reason, v.sample_rank, k.position,
              v.reviewed_verdict, v.reviewed_at, v.review_note
         FROM (${COUNTED_SQL}) c
         JOIN constraint_verdicts v ON v.submission_id = c.id
         JOIN lab_constraints k ON k.lab_id = ? AND k.constraint_id = v.constraint_id
         JOIN users u ON u.id = c.student_id
        ORDER BY v.submission_id, k.position`,
    )
    .all(labId, labId) as unknown as VerdictRow[];

  const passes = rows.filter((r) => r.verdict === 'pass');
  const sampleSize = Math.ceil(passes.length / 10); // FAQ-10: ceil(10%), so one pass gives one sample
  const sample = [...passes].sort((a, b) => a.sample_rank - b.sample_rank).slice(0, sampleSize);
  const order = { violation: 0, unsure: 1, pass: 2 } as const;
  const items: QueueItem[] = [...rows.filter((r) => r.verdict !== 'pass'), ...sample]
    .sort(
      (a, b) =>
        order[a.verdict] - order[b.verdict] || a.submission_id - b.submission_id || a.position - b.position,
    )
    .map((r) => ({
      submissionId: r.submission_id,
      studentId: r.student_id,
      studentName: r.student_name,
      constraint: r.constraint_id,
      text: r.text,
      deduction: r.deduction,
      verdict: r.verdict,
      source: r.source,
      evidence: JSON.parse(r.evidence_json) as unknown,
      unsureReason: r.unsure_reason ?? null,
      reason: r.reason ?? null,
      inSample: r.verdict === 'pass',
      reviewedVerdict: r.reviewed_verdict ?? null,
      reviewedAt: r.reviewed_at ?? null,
      reviewNote: r.review_note ?? null,
    }));

  return {
    labId,
    publishedAt,
    counted: counted.map((c) => ({
      id: Number(c.id),
      studentId: Number(c.student_id),
      status: c.status,
      reviewed: Number(c.reviewed),
    })),
    pendingSubmissions,
    passVerdicts: passes.length,
    sampledPass: sample.length,
    unreviewedCount: items.filter((i) => i.reviewedVerdict === null).length,
    items,
  };
}

export function reviewQueueRouter(db: DatabaseSync, sampleRng?: SampleRng) {
  function show(req: Request, res: Response) {
    const lab = loadLabForStaff(
      db,
      String(req.params.labId),
      res.locals.caller as Caller,
      res,
      'Students cannot see the review queue.',
    );
    if (!lab) return;
    const q = loadLabQueue(db, lab.id, lab.published_at, sampleRng);
    res.json({
      labId: q.labId,
      countedSubmissions: q.counted.length,
      pendingSubmissions: q.pendingSubmissions,
      passVerdicts: q.passVerdicts,
      sampledPass: q.sampledPass,
      unreviewedCount: q.unreviewedCount,
      publishedAt: q.publishedAt,
      items: q.items,
    });
  }

  const router = Router();
  router.get('/labs/:labId/review-queue', bearer(db), show);
  return router;
}
