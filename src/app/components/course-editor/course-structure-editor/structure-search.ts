import type { SectionState, LevelState, SubLevelState } from './structure.types';

interface Labels {
  section(item: SectionState): string;
  level(item: LevelState): string;
  subLevel(item: SubLevelState): string;
}

export function searchSections(all: SectionState[], query: string, labels: Labels) {
  const expandedSections: Record<string, boolean> = {};
  const expandedLevels: Record<string, boolean> = {};
  const term = query.trim().toLowerCase();
  const matches = (title: string) => title.toLowerCase().includes(term);
  const sections = !term ? all : all.filter(section => {
    let found = matches(labels.section(section));
    for (const level of section.levels) {
      if (matches(labels.level(level))) found = true;
      if (level.subLevels?.some(lesson => matches(labels.subLevel(lesson)))) {
        expandedLevels[level.id ?? level.tempId] = true;
        found = true;
      }
    }
    if (found) expandedSections[section.id ?? section.tempId] = true;
    return found;
  });
  return { sections, expandedSections, expandedLevels };
}

// A filtered drag should leave the hidden rows in their original slots.
export function reorderVisibleSections(
  all: SectionState[], visible: SectionState[], dragged: SectionState, target: number
): boolean {
  const from = visible.indexOf(dragged);
  if (from < 0 || !visible[target] || from === target) return false;
  const rows = new Set(visible);
  const slots = all.flatMap((row, i) => rows.has(row) ? [i] : []);
  if (slots.length !== visible.length) return false;
  const ordered = visible.slice();
  ordered.splice(from, 1);
  ordered.splice(target, 0, dragged);
  slots.forEach((slot, i) => all[slot] = ordered[i]);
  return true;
}
