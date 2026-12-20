import { buildSlides, parseTask, collectValidationRules } from './lesson';
import type { SubLevelComplete } from 'node/src/types';

describe('Lesson data', () => {
  it('includes editor and result slides only for enabled tasks', () => {
    const lessons = [
      { subLevel: { includeTask: false }, subLevelTasks: [{}] },
      { subLevel: {}, subLevelTasks: [{}] },
      { subLevel: {}, subLevelTasks: [] }
    ] as SubLevelComplete[];
    expect(buildSlides(lessons).map(s => s.mode)).toEqual(['content', 'content', 'editor', 'result', 'content']);
    expect(buildSlides(null)).toEqual([]);
  });

  it('supports legacy JSON and skips malformed rule lists', () => {
    const task = parseTask({ langId: 2, correctStrokes: '[1]', userStrokes: 'bad', validationRules: '{"css":[1]}' });
    expect(task.codingLangId).toBe(2);
    expect(task.correctStrokes).toEqual([1]);
    expect(task.userStrokes).toEqual([]);
    expect(collectValidationRules([task, { validationRules: { html: {}, css: [2] } }]))
      .toEqual({ html: [], css: [1, 2], js: [] });
  });
});
