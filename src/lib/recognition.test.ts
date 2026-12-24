import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateAgainstTarget } from './recognition';
import type { BlindRecognitionResult, RecognitionCandidate } from '../types';

function makeCandidate(char: string, score: number): RecognitionCandidate {
  return {
    char,
    score,
    chamferScore: score,
    diceScore: score,
    hogScore: score,
    densityScore: score,
  };
}

function makeBlindResult(
  status: BlindRecognitionResult['status'],
  top1: RecognitionCandidate | null,
  top2: RecognitionCandidate | null = null,
  reason?: string,
): BlindRecognitionResult {
  return {
    status,
    reason,
    top1,
    top2,
    margin: top1 && top2 ? top1.score - top2.score : top1 ? top1.score : 0,
    candidates: [top1, top2].filter((c): c is RecognitionCandidate => c !== null),
    source: 'local-blind',
  };
}

test('marks empty canvas as empty', () => {
  const verdict = evaluateAgainstTarget(makeBlindResult('empty', null), 'ក');
  assert.equal(verdict.kind, 'empty');
  assert.equal(verdict.targetChar, 'ក');
});

test('marks confident exact match as correct', () => {
  const verdict = evaluateAgainstTarget(
    makeBlindResult('confident', makeCandidate('ក', 0.88), makeCandidate('គ', 0.72)),
    'ក',
  );
  assert.equal(verdict.kind, 'correct');
  if (verdict.kind === 'correct') {
    assert.equal(verdict.recognizedChar, 'ក');
    assert.equal(verdict.targetChar, 'ក');
  }
});

test('marks ខ drawn for target ក strictly as wrong with recognizedChar ខ', () => {
  const verdict = evaluateAgainstTarget(
    makeBlindResult('confident', makeCandidate('ខ', 0.85), makeCandidate('ក', 0.65)),
    'ក',
  );
  assert.equal(verdict.kind, 'wrong');
  if (verdict.kind === 'wrong') {
    assert.equal(verdict.recognizedChar, 'ខ');
    assert.equal(verdict.targetChar, 'ក');
  }
});

test('marks uncertain or invalid results strictly as uncertain (never correct)', () => {
  const uncertain = evaluateAgainstTarget(
    makeBlindResult('uncertain', makeCandidate('ក', 0.55), makeCandidate('គ', 0.54), 'low_confidence'),
    'ក',
  );
  assert.equal(uncertain.kind, 'uncertain');

  const invalid = evaluateAgainstTarget(
    makeBlindResult('invalid', null, null, 'single_line'),
    'ក',
  );
  assert.equal(invalid.kind, 'uncertain');
});
