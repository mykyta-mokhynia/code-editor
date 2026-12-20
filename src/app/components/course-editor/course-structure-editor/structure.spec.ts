import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { of } from 'rxjs';
import { editorTestProviders } from 'src/testing/editor-test-providers';
import { CourseStructureEditorComponent } from './course-structure-editor.component';
import { CourseStructure } from './course-structure';
import { CourseTitles } from './course-titles';
import { inspectCourse } from './course-validation';
import { reorderVisibleSections, searchSections } from './structure-search';
import type { SectionState, LevelState, SubLevelState } from './structure.types';

const languages = [1, 2].map(langId => ({ langId, title: 'Course', description: null }));
const titles = new CourseTitles(1);
const translations = () => languages.map(({ langId }) => ({
  langId, title: 'Same title', content: 'Lesson', task: ''
}));
function section(id: number): SectionState {
  const sub: SubLevelState = {
    tempId: 'lesson-' + id, orderNum: 1, translations: translations(),
    codingLangIds: [], hasCodeEditor: false
  };
  const level: LevelState = {
    tempId: 'level-' + id, orderNum: 1, translations: translations(),
    isActive: true, subLevels: [sub]
  };
  return { id, tempId: 'section-' + id, orderNum: id, title: 'Section', translations: translations(), levels: [level] };
}

describe('Course structure', () => {
  it('keeps duplicate names distinct and reports each issue once', () => {
    const tree = [section(1), section(2)];
    const level = tree[1].levels[0];
    level.subLevels[0].translations[1].content = ' <p></p> ';
    const report = inspectCourse(tree, languages, titles);
    expect([...report.incomplete]).toEqual([level]);
    expect(report.problems.map(p => p.type)).toEqual(['sublevel']);
    expect(report.issues.get(tree[1])[0]).toContain('Missing French content');
    expect(report.issues.has(tree[0])).toBeFalse();
    expect([...report.languages]).toEqual([2]);
  });

  it('checks enabled languages and requires a separate workspace for each task', () => {
    const tree = section(1);
    const lesson = tree.levels[0].subLevels[0];
    lesson.translations[0].task = 'Write code';
    lesson.hasCodeEditor = true;
    lesson.codeEditorData = [{ langId: 1 }];
    const check = () => inspectCourse([tree], languages, titles).problems;
    expect(check()[0].issues).toEqual(['Task exists but missing for: French']);
    expect(inspectCourse([tree], languages.slice(0, 1), titles).problems).toEqual([]);
    lesson.translations[1].task = 'Écrire';
    expect(check()[0].issues).toEqual(['Missing code workspace for French']);
    lesson.hasTask = false;
    expect(check()).toEqual([]);
  });

  it('isolates input translations and preserves the disabled task flag on save', () => {
    const original = section(1);
    original.levels[0].subLevels[0].hasTask = false;
    const structure = new CourseStructure(languages, 1);
    const copy = structure.cloneSections([original]);
    copy[0].levels[0].subLevels[0].translations[0].title = 'Changed';
    expect(original.levels[0].subLevels[0].translations[0].title).toBe('Same title');
    expect(structure.serialize(copy)[0].levels[0].subLevels[0].hasTask).toBeFalse();
  });

  it('expands every matching level and keeps hidden rows in place on drop', () => {
    const rows = [section(1), section(2), section(3)];
    rows[0].levels.push(section(4).levels[0]);
    const result = searchSections(rows, ' LESSON ', {
      section: () => '', level: () => '', subLevel: s => s.tempId === 'lesson-2' ? '' : 'Lesson'
    });
    expect(Object.keys(result.expandedLevels)).toEqual(['level-1', 'level-4', 'level-3']);
    expect(reorderVisibleSections(rows, result.sections, rows[1], 0)).toBeFalse();
    expect(reorderVisibleSections(rows, result.sections, rows[2], 0)).toBeTrue();
    expect(rows.map(row => row.id)).toEqual([3, 2, 1]);
  });

  function setup(confirmed: boolean) {
    TestBed.configureTestingModule({
      imports: [CourseStructureEditorComponent],
      providers: [...editorTestProviders(), {
        provide: MatDialog, useValue: { open: () => ({ afterClosed: () => of(confirmed) }) }
      }]
    });
    const fixture = TestBed.createComponent(CourseStructureEditorComponent);
    fixture.componentRef.setInput('languages', languages);
    fixture.componentRef.setInput('sections', [section(1), section(2)]);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('removes the selected search result instead of its unfiltered neighbor', () => {
    const editor = setup(false);
    editor.sectionsState[1].translations[0].title = 'Target';
    editor.searchQuery = 'Target';
    editor.onSearchChange();
    editor.deleteSection(editor.filteredSections[0], new Event('click'));
    expect(editor.sectionsState.map(row => row.id)).toEqual([1]);
  });

  for (const confirmed of [false, true]) {
    it(confirmed ? 'disables only the invalid level on confirmation' : 'leaves levels active on cancel', () => {
      const editor = setup(confirmed);
      editor.sectionsState[1].levels[0].subLevels = [];
      const save = spyOn(editor.save, 'emit');
      editor.onSave();
      expect(editor.sectionsState.map(s => s.levels[0].isActive)).toEqual([true, !confirmed]);
      expect(save.calls.count()).toBe(Number(confirmed));
    });
  }
});
