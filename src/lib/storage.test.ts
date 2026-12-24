import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PROGRESS,
  recordCorrectDraw,
  recordGameScore,
  recordLetterLearned,
  recordPracticeAttempt,
} from './storage';

test('correct drawing awards exactly one star and marks mastery', () => {
  const next = recordCorrectDraw(DEFAULT_PROGRESS, '01');
  assert.equal(next.stars, 1);
  assert.deepEqual(next.drawnMasteredIds, ['01']);
  assert.deepEqual(next.learnedIds, ['01']);
  assert.equal(next.drawCounts['01'], 1);
  assert.ok(next.achievements.includes('first_letter'));
  assert.ok(next.achievements.includes('first_writer'));
});

test('wrong or uncertain attempt awards zero stars and records practice count', () => {
  const next = recordPracticeAttempt(DEFAULT_PROGRESS, '02');
  assert.equal(next.stars, 0);
  assert.deepEqual(next.drawnMasteredIds, []);
  assert.equal(next.wrongAttempts['02'], 1);
});

test('recordLetterLearned never duplicates learned IDs', () => {
  const once = recordLetterLearned(DEFAULT_PROGRESS, '05');
  const twice = recordLetterLearned(once, '05');
  assert.deepEqual(twice.learnedIds, ['05']);
});

test('recordGameScore keeps highest score and unlocks game_champion at 5', () => {
  const after1 = recordGameScore(DEFAULT_PROGRESS, 'match-photo', 5, 1);
  const after2 = recordGameScore(after1, 'match-photo', 3, 0);
  assert.equal(after2.gameHighScores['match-photo'], 5);
  assert.equal(after2.stars, 1);
  assert.ok(after2.achievements.includes('game_champion'));
});
