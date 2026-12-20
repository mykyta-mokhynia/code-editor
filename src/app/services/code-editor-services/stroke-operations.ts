import { StrokeType, type Stroke, type StrokeWithLine } from '../../types/code-editor/stroke.types';

export function detectAutoCompleteBoundary(beforeText: string, afterText: string, currentStrokes: readonly Stroke[], focusedStrokeId: number | null): { inCurrentLine: boolean; tagName?: string } | null {
  // Проверяем HTML теги
  const htmlMatch = beforeText.match(/<([a-zA-Z][\w-]*)([^<>]*)>$/);
  if (htmlMatch) {
    const tagName = htmlMatch[1].toLowerCase();
    const closing = `</${tagName}>`;

    // Проверяем закрывающий тег в текущей строке
    if (afterText.startsWith(closing)) {
      return { inCurrentLine: true, tagName };
    }

    // МНОГОСТРОЧНАЯ ЛОГИКА: ищем закрывающий тег в следующих строках
    const currentIndex = currentStrokes.findIndex(s => s.id === focusedStrokeId);

    if (currentIndex >= 0) {
      // Ищем закрывающий тег в следующих строках
      for (let i = currentIndex + 1; i < currentStrokes.length; i++) {
        const nextStroke = currentStrokes[i];
        if (!nextStroke) break;

        const nextText = nextStroke.text ?? '';

        // Если нашли закрывающий тег
        if (nextText.includes(closing)) {
          return { inCurrentLine: false, tagName };
        }

        // Если встретили другой открывающий тег на том же уровне - прекращаем поиск
        const nextDepth = nextStroke.depth ?? 0;
        const currentDepth = currentStrokes[currentIndex]?.depth ?? 0;
        if (nextDepth <= currentDepth && nextText.match(/<[a-zA-Z][\w-]*[^>]*>/)) {
          break;
        }
      }
    }
  }

  // Проверяем парные символы (скобки, фигурные скобки)
  const trimmedBefore = beforeText.replace(/\s+$/g, '');
  const lastChar = trimmedBefore.charAt(trimmedBefore.length - 1);
  const pairs: Record<string, string> = {
    '{': '}',
    '[': ']',
    '(': ')',
  };

  const expectedClosing = pairs[lastChar];
  if (expectedClosing && afterText.startsWith(expectedClosing)) {
    return { inCurrentLine: true };
  }

  return null;
}

export function calculateInsertionDepth(strokes: Stroke[], insertIndex: number): number {
  const previousStroke = insertIndex > 0 ? strokes[insertIndex - 1] : undefined;
  const nextStroke = insertIndex < strokes.length ? strokes[insertIndex] : undefined;
  return resolveTargetDepth(previousStroke, nextStroke);
}

export function resolveTargetDepth(previousStroke?: Stroke, nextStroke?: Stroke): number {
  if (previousStroke?.type === StrokeType.OPEN) {
    const parentDepth = previousStroke.depth ?? 0;
    if (!nextStroke) {
      return parentDepth + 1;
    }
    if (nextStroke.depth > parentDepth) {
      return parentDepth + 1;
    }
    if (nextStroke.type === StrokeType.CLOSE && nextStroke.depth === parentDepth) {
      return parentDepth + 1;
    }
  }

  if (previousStroke) {
    return previousStroke.depth ?? 0;
  }

  if (nextStroke) {
    return nextStroke.depth ?? 0;
  }

  return 0;
}

export function nextStrokeIds(current: readonly Stroke[], count: number): number[] {
  const max = current.reduce((id, stroke) => Math.max(id, stroke.id), 0);
  return Array.from({ length: count }, (_, index) => max + index + 1);
}

export function sameStroke(a: Stroke, b: Stroke): boolean {
  return a.id === b.id && a.type === b.type && a.text === b.text
    && (a.depth ?? 0) === (b.depth ?? 0) && (a.flags ?? 0) === (b.flags ?? 0)
    && (a.closeId ?? null) === (b.closeId ?? null) && a.childCount === b.childCount;
}

export function areStrokesEqual(left: Stroke[], right: Stroke[]): boolean {
  return left.length === right.length && left.every((row, i) => sameStroke(row, right[i]));
}

export function areStrokeWithLineArraysEqual(left: StrokeWithLine[], right: StrokeWithLine[]): boolean {
  return left.length === right.length && left.every((row, i) =>
    row.lineNumber === right[i].lineNumber && sameStroke(row, right[i]));
}

export function normalizeEditorSegment(segment?: string): string {
  return (segment ?? '').replace(/\r?\n/g, '').replace(/\u00A0/g, ' ');
}
