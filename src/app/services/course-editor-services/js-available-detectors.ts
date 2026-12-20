import { JS_AVAILABLE_BLOCKS } from './js-available-blocks.config';

type DetectorFn = (source: string) => number;

const patternCount = (regex: RegExp, source: string): number => {
  if (!source) {
    return 0;
  }
  const matches = source.match(regex);
  return matches ? matches.length : 0;
};

export const JS_AVAILABLE_DETECTORS: Record<string, DetectorFn> = {
  'const-declaration': source => patternCount(/\bconst\s+[a-zA-Z_$][\w$]*\s*=/g, source),
  'let-declaration': source => patternCount(/\blet\s+[a-zA-Z_$][\w$]*\s*=/g, source),
  'function-declaration': source => patternCount(/\bfunction\s+[a-zA-Z_$][\w$]*\s*\(/g, source),
  'arrow-function': source => patternCount(/\bconst\s+[a-zA-Z_$][\w$]*\s*=\s*(async\s*)?\([^)]*\)\s*=>/g, source),
  'async-function': source => patternCount(/\basync\s+function\s+[a-zA-Z_$][\w$]*\s*\(/g, source),
  'if-statement': source => patternCount(/\bif\s*\(/g, source),
  'for-loop': source => patternCount(/\bfor\s*\(\s*(let|var|const)?[^)]*;\s*[^)]*;\s*[^)]*\)/g, source),
  'for-each-loop': source => patternCount(/\bfor\s*\(\s*(const|let|var)\s+[a-zA-Z_$][\w$]*\s+of\s+[^)]+\)/g, source),
  'while-loop': source => patternCount(/\bwhile\s*\(/g, source),
  'strict-equality': source => patternCount(/===/g, source),
  'logical-and': source => patternCount(/&&/g, source),
  'string-literal': source => patternCount(/(['"])(?:\\.|(?!\1).)*\1/g, source),
  'number-literal': source => patternCount(/\b\d+(\.\d+)?\b/g, source),
  'import-statement': source => patternCount(/\bimport\s+[^;]+;/g, source),
  'export-statement': source => patternCount(/\bexport\s+(?:const|function|class|default|\{)/g, source),
  'console-log': source => patternCount(/\bconsole\.log\s*\(/g, source)
};

export const detectedJsBlocks = (source: string) => {
  const trimmed = source?.trim() ?? '';
  if (!trimmed) {
    return [];
  }
  return JS_AVAILABLE_BLOCKS.map(block => {
    const detector = JS_AVAILABLE_DETECTORS[block.id];
    const count = detector ? detector(trimmed) : 0;
    if (count <= 0) {
      return null;
    }
    return { ...block, count };
  }).filter((entry): entry is typeof JS_AVAILABLE_BLOCKS[number] => entry !== null);
};

