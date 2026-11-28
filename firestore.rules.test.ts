import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules uses rules_version 2 and default-deny catch-all', () => {
  assert.match(rulesText, /rules_version\s*=\s*'2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email_verified and owner checks', () => {
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /request\.auth\.uid == userId/);
  assert.match(rulesText, /allow list: if false;/);
});

test('firestore.rules covers every collection declared in firebase-blueprint.json', () => {
  const paths = Object.keys(blueprint.firestore);
  assert.ok(paths.includes('/users/{userId}'));
  assert.ok(paths.includes('/users/{userId}/configs/{configId}'));
  assert.ok(paths.includes('/users/{userId}/runbooks/{runbookId}'));
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/configs\/\{configId\}/);
  assert.match(rulesText, /match \/runbooks\/\{runbookId\}/);
});

test('Dirty Dozen guards: ID validation, strict hasOnly, request.time, terminal state locking, and secure list queries', () => {
  assert.match(rulesText, /isValidId\(id\)/);
  assert.match(rulesText, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  assert.match(rulesText, /existing\(\)\.status != 'archived'/);
  assert.match(rulesText, /existing\(\)\.status != 'resolved'/);
  assert.match(rulesText, /allow list: if isOwner\(userId\) && resource\.data\.ownerId == request\.auth\.uid;/);
});
