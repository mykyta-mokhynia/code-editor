const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planCourseTasks } = require('../dist/modules/admin/course-tasks');
const { assembleCode, cssSyntaxErrors } = require('../dist/modules/validators/source-code');

const existing = [
  { id: 8, coding_lang_id: 1, lang_id: 1 },
  { id: 9, coding_lang_id: 1, lang_id: 2 }
];
const task = { id: 8, codingLangId: 1, langId: 1, userStrokes: [], validationRules: { preview: 1, css: [] } };
const draft = { hasCodeEditor: true, codeEditorData: [task], translations: [{ langId: 1, task: 'Write CSS' }] };

test('sync keeps explicit empty strokes and does not mutate the source rules', () => {
  const { tasks, removedIds } = planCourseTasks(3, draft, existing);
  assert.deepEqual(removedIds, [9]);
  assert.deepEqual(tasks[0].userStrokes, []);
  assert.equal(tasks[0].correctStrokes, null);
  assert.deepEqual(tasks[0].validationRules, { css: [], taskInstructions: 'Write CSS' });
  assert.equal(task.validationRules.preview, 1);
});

test('legacy rules support clearing instructions and disabling the workspace', () => {
  const legacy = { ...task, validationRules: '{"taskInstructions":"old","html":[1]}' };
  const result = planCourseTasks(3, { hasCodeEditor: true, codeEditorData: [legacy] }, existing);
  assert.deepEqual(result.tasks[0].validationRules, { html: [1], taskInstructions: '' });
  assert.deepEqual(planCourseTasks(3, { hasCodeEditor: false }, existing), { tasks: [], removedIds: [8, 9] });
});

test('rejects malformed or duplicate tasks before scheduling deletes', () => {
  for (const codeEditorData of [{}, [null], [task, task], [{ ...task, langId: 0 }]]) {
    assert.throws(() => planCourseTasks(3, { ...draft, codeEditorData }, existing));
  }
});

test('assembly keeps blank lines, source order and fallback language', () => {
  const rows = [{ text: 'a' }, { codingLangId: 2, text: 'b' }, {}, { langId: 3, text: 'c' }];
  assert.deepEqual(assembleCode(rows, 1), { html: 'a\n', css: 'b', js: 'c' });
});

test('CSS ignores quoted and commented braces and reports real offsets', () => {
  assert.deepEqual(cssSyntaxErrors('a{content:"}"} /* {\n } */'), []);
  assert.deepEqual(cssSyntaxErrors('} a {\nb { }').map(e => [e.ruleId, e.strokeNum]),
    [['CSS_SYNTAX_STRAY_CLOSE', 0], ['CSS_SYNTAX_UNBALANCED', 0]]);
});

test('missing workspace data preserves tasks while an explicit empty list clears them', () => {
  for (const partial of [{}, { hasCodeEditor: true, codeEditorData: null }]) {
    assert.deepEqual(planCourseTasks(3, partial, existing), { tasks: [], removedIds: [] });
  }
  assert.deepEqual(planCourseTasks(3, { ...draft, codeEditorData: [] }, existing).removedIds, [8, 9]);
});

test('copied tasks only reuse IDs from the target lesson and language', () => {
  const copy = { ...draft, codeEditorData: [{ ...task, id: 100 }, { ...task, langId: 3 }] };
  const result = planCourseTasks(3, copy, existing);
  assert.deepEqual(result.tasks.map(row => row.id), [8, undefined]);
  assert.deepEqual(result.removedIds, [9]);
});
