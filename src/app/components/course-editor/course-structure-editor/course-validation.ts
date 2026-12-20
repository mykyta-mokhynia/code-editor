import type { CourseLangData } from '../course-editor.component';
import type { CourseTitles } from './course-titles';
import type { SectionState, LevelState, SubLevelState, ValidationProblem } from './structure.types';

type Item = SectionState | LevelState | SubLevelState;

export interface CourseReport {
  issues: Map<Item, string[]>;
  problems: ValidationProblem[];
  incomplete: Set<LevelState>;
  languages: Set<number>;
}

// Display titles are not unique. Keep the actual objects for tooltips and save decisions.
export function inspectCourse(
  sections: SectionState[], languages: CourseLangData[], titles: CourseTitles
): CourseReport {
  const active = languages.filter(lang => lang.isActive !== false).map(lang => lang.langId);
  const report: CourseReport = {
    issues: new Map(), problems: [], incomplete: new Set(), languages: new Set()
  };
  const name = (id: number) => titles.getLanguageName(id);

  function missingTitles(item: SectionState | LevelState): string[] {
    const issues: string[] = [];
    for (const id of active) {
      if (!item.translations?.find(t => t.langId === id)?.title?.trim()) {
        report.languages.add(id);
        issues.push(`Missing ${name(id)} translation`);
      }
    }
    return issues;
  }

  function checkLesson(lesson: SubLevelState): string[] {
    const issues: string[] = [];
    const tasks = new Set<number>();
    for (const id of active) {
      const row = lesson.translations?.find(t => t.langId === id)
        ?? lesson.subLevelLangs?.find(t => t.langId === id);
      const content = row?.content?.trim();
      if (!content || content === '<p></p>') {
        issues.push(`Missing ${name(id)} content`);
        report.languages.add(id);
      }
      if (row?.task?.trim()) tasks.add(id);
    }
    if (!tasks.size || lesson.hasTask === false) return issues;
    const missing = active.filter(id => !tasks.has(id));
    if (missing.length) {
      missing.forEach(id => report.languages.add(id));
      issues.push(`Task exists but missing for: ${missing.map(name).join(', ')}`);
    }
    const workspaces = lesson.codeEditorData;
    if (!lesson.hasCodeEditor || !Array.isArray(workspaces) || !workspaces.length) {
      tasks.forEach(id => report.languages.add(id));
      issues.push('Missing code workspace (required when task exists)');
    } else {
      for (const id of tasks) {
        if (!workspaces.some(task => task?.langId === id)) {
          report.languages.add(id);
          issues.push(`Missing code workspace for ${name(id)}`);
        }
      }
    }
    return issues;
  }

  for (const section of sections) {
    const sectionTitle = titles.getSectionTitle(section);
    const sectionIssues = missingTitles(section);
    if (sectionIssues.length) {
      report.problems.push({ type: 'section', sectionTitle, issues: [...sectionIssues] });
    }
    for (const level of section.levels) {
      const levelTitle = titles.getLevelTitle(level);
      const levelIssues = missingTitles(level);
      if (!level.subLevels?.length) {
        report.incomplete.add(level);
        if (active.length) levelIssues.push('No sub-levels found (level must have at least one sub-level)');
      }
      if (levelIssues.length) {
        report.problems.push({ type: 'level', sectionTitle, levelTitle, issues: [...levelIssues] });
      }
      for (const lesson of level.subLevels ?? []) {
        const issues = checkLesson(lesson);
        if (!issues.length) continue;
        const subLevelTitle = titles.getSubLevelTitle(lesson);
        report.issues.set(lesson, issues);
        report.problems.push({ type: 'sublevel', sectionTitle, levelTitle, subLevelTitle, issues });
        for (const issue of issues) levelIssues.push(`${subLevelTitle}: ${issue}`);
      }
      if (levelIssues.length) {
        report.incomplete.add(level);
        report.issues.set(level, levelIssues);
        for (const issue of levelIssues) sectionIssues.push(`${levelTitle}: ${issue}`);
      }
    }
    if (sectionIssues.length) report.issues.set(section, sectionIssues);
  }
  return report;
}
