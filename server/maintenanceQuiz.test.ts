import assert from 'node:assert/strict';
import test from 'node:test';
import { QUESTIONS, buildQuestion, quizPoints } from './maintenanceQuiz.ts';

test('every question has four different answers', () => {
  for (const q of QUESTIONS) assert.equal(new Set(q.slice(1)).size, 4, q[0]);
});

test('shuffling keeps track of the right answer', () => {
  for (let i = 0; i < QUESTIONS.length; i++) {
    for (const r of [0, 1]) {
      const b = buildQuestion(i, (n) => Math.min(r, n - 1));
      assert.equal(b.choices[b.correct], QUESTIONS[i][1]);
    }
  }
});

test('points grow with each right answer in a row, then stay at 12', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 50].map(quizPoints), [4, 6, 8, 10, 12, 12, 12]);
});
