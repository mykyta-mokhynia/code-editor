import type { ValidationError } from './validation-types';

interface SourceRow {
  langId?: number;
  codingLangId?: number;
  text?: string;
}

export function assembleCode(rows: SourceRow[], fallback?: number) {
  const html: string[] = [];
  const css: string[] = [];
  const js: string[] = [];
  for (const row of rows) {
    const id = row.langId || row.codingLangId || fallback;
    if (id === 1) html.push(row.text ?? '');
    if (id === 2) css.push(row.text ?? '');
    if (id === 3) js.push(row.text ?? '');
  }
  return { html: html.join('\n'), css: css.join('\n'), js: js.join('\n') };
}

// Structural diagnostics only. Track comments and strings across line boundaries.
export function cssSyntaxErrors(css: string): ValidationError[] {
  const errors: ValidationError[] = [];
  const open: number[] = [];
  let comment = false;
  let quote = '';
  css.split('\n').forEach((line, strokeNum) => {
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (comment) {
        if (char === '*' && line[i + 1] === '/') {
          comment = false;
          i++;
        }
      } else if (char === '\\') {
        i++;
      } else if (quote) {
        if (char === quote) quote = '';
      } else if (char === '/' && line[i + 1] === '*') {
        comment = true;
        i++;
      } else if (char === '"' || char === "'") {
        quote = char;
      } else if (char === '{') {
        open.push(strokeNum);
      } else if (char === '}' && open.pop() === undefined) {
        errors.push({
          type: 'val-error', severity: 'error', strokeNum,
          text: 'Unexpected closing brace "}" in CSS', ruleId: 'CSS_SYNTAX_STRAY_CLOSE'
        });
      }
    }
  });
  if (open.length) {
    errors.push({
      type: 'val-error', severity: 'error', strokeNum: open[open.length - 1],
      text: 'Unbalanced braces in CSS (missing "}")', ruleId: 'CSS_SYNTAX_UNBALANCED'
    });
  }
  return errors;
}
