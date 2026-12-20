import { Injectable } from '@angular/core';

import { Stroke, StrokeType } from 'src/app/types';
import { LangId } from 'src/app/types/enums/coding-languages.enum';

export interface NormalizeContext {
  language: LangId;
  available?: AvailableContext;
  indentSize?: number;
}

export interface AvailableContext {
  tags?: Set<string>;
  cssSelectors?: Set<string>;
  jsKeywords?: Set<string>;
  maxDepth?: number;
}

export interface NormalizeResult {
  strokes: Stroke[];
  errors: string[];
  warnings: string[];
}

@Injectable({
  providedIn: 'root',
})
export class TextToEditModeService {
  normalize(strokes: Stroke[], context: NormalizeContext): NormalizeResult {
    const state = this.createState(context);

    for (const stroke of strokes) {
      this.dispatchStroke(stroke, state);
    }

    const result = this.finalize(state);
    if (!result.strokes.length) {
      result.strokes = strokes.map(stroke => ({ ...stroke }));
    }

    console.log('[TextToEditMode] normalize - completed:', {
      inputStrokesCount: strokes.length,
      outputStrokesCount: result.strokes.length,
      errorsCount: result.errors.length,
      warningsCount: result.warnings.length,
      outputStrokes: result.strokes.map(s => ({
        id: s.id,
        type: s.type,
        text: s.text?.slice(0, 50),
        depth: s.depth,
      })),
      affectedStrokeIds: strokes.map(s => s.id),
      createdStrokeIds: result.strokes.map(s => s.id).filter(id => !strokes.some(s => s.id === id)),
    });

    return result;
  }

  private createState(context: NormalizeContext): CompilationState {
    return {
      context,
      errors: [],
      warnings: [],
      stack: [],
      language: this.resolveLanguage(context.language),
      output: [],
    };
  }

  private dispatchStroke(stroke: Stroke, state: CompilationState): void {
    if (!state.language.guard(stroke, state)) {
      return;
    }

    state.language.process(stroke, state);
  }

  private finalize(state: CompilationState): NormalizeResult {
    state.language.onFinish(state);

    if (state.stack.length) {
      const unclosed = state.stack.map(frame => `<${frame.tagName}>`).join(', ');
      state.errors.push(
        `${LangId[state.context.language]}: unclosed constructs detected: ${unclosed}. Fix the structure before leaving text mode.`,
      );
    }

    const normalizedStrokes = this.applyStructuralDepth(state.output, state.context);

    return {
      strokes: normalizedStrokes,
      errors: state.errors,
      warnings: state.warnings,
    };
  }

  private resolveLanguage(language: LangId): LanguageStrategy {
    switch (language) {
      case LangId.HTML:
        return new HtmlStrategy();
      case LangId.CSS:
        return new CssStrategy();
      case LangId.JS:
        return new JsStrategy();
      default:
        return new UnsupportedStrategy(language);
    }
  }

  private applyStructuralDepth(strokes: Stroke[], context: NormalizeContext): Stroke[] {
    const adjusted: Stroke[] = [];
    const stack: StrokeType[] = [];
    const maxDepth = context.available?.maxDepth;

    for (const stroke of strokes) {
      switch (stroke.type) {
        case StrokeType.OPEN: {
          const depth = this.clampDepth(stack.length, maxDepth);
          adjusted.push({ ...stroke, depth });
          stack.push(StrokeType.OPEN);
          break;
        }
        case StrokeType.SELF: {
          const depth = this.clampDepth(stack.length, maxDepth);
          adjusted.push({ ...stroke, depth });
          break;
        }
        case StrokeType.TEXT: {
          const depth = this.clampDepth(stack.length, maxDepth);
          adjusted.push({ ...stroke, depth });
          break;
        }
        case StrokeType.CLOSE: {
          const depth = this.clampDepth(stack.length > 0 ? stack.length - 1 : 0, maxDepth);
          adjusted.push({ ...stroke, depth });
          if (stack.length) {
            stack.pop();
          }
          break;
        }
        default: {
          adjusted.push({ ...stroke });
        }
      }
    }

    return adjusted;
  }

  private clampDepth(depth: number, maxDepth: number | undefined): number {
    if (maxDepth === undefined) {
      return depth;
    }
    return Math.min(depth, maxDepth);
  }
}

interface CompilationState {
  context: NormalizeContext;
  errors: string[];
  warnings: string[];
  stack: TagFrame[];
  language: LanguageStrategy;
  output: Stroke[];
}

interface TagFrame {
  tagName: string;
  stroke: Stroke;
}

interface LanguageStrategy {
  guard(stroke: Stroke, state: CompilationState): boolean;
  process(stroke: Stroke, state: CompilationState): void;
  onFinish(state: CompilationState): void;
}

class HtmlStrategy implements LanguageStrategy {
  private pendingTag: PendingTag | null = null;

  guard(): boolean {
    return true;
  }

  process(stroke: Stroke, state: CompilationState): void {
    if (this.pendingTag) {
      this.pendingTag.lines.push({ ...stroke });

      if (this.endsTag(stroke.text)) {
        this.flushPending(state);
      }
      return;
    }

    if (stroke.type === StrokeType.TEXT) {
      const trimmed = stroke.text.trim();
      if (this.looksLikeTagStart(trimmed)) {
        this.pendingTag = {
          base: { ...stroke },
          lines: [{ ...stroke }],
        };

        if (this.endsTag(trimmed)) {
          this.flushPending(state);
        }
        return;
      }

      this.pushText(stroke, state);
      return;
    }

    if (stroke.type === StrokeType.OPEN || stroke.type === StrokeType.SELF) {
      const normalized = this.normalizeTag(stroke);
      const adjusted = this.applyIndentFromText(normalized, stroke.text, state);
      this.pushStructured(adjusted, state);
      return;
    }

    if (stroke.type === StrokeType.CLOSE) {
      const normalized = this.normalizeClose(stroke);
      const adjusted = this.applyIndentFromText(normalized, stroke.text, state);
      this.pushStructured(adjusted, state);
      return;
    }

    this.pushText(stroke, state);
  }

  onFinish(state: CompilationState): void {
    if (!this.pendingTag) {
      return;
    }

    const snippet = this.pendingTag.lines.map(line => line.text).join(' ').trim();
    state.errors.push(
      `HTML: unable to complete tag "${snippet}". Finish the construct before leaving text mode.`,
    );

    for (const line of this.pendingTag.lines) {
      this.pushText(line, state);
    }

    this.pendingTag = null;
  }

  private flushPending(state: CompilationState): void {
    if (!this.pendingTag) {
      return;
    }

    const combined = this.pendingTag.lines.map(line => line.text).join('\n');
    const normalized = this.normalizeCombinedTag(this.pendingTag.base, combined);

    if (!normalized) {
      const snippet = combined.replace(/\s+/g, ' ').trim();
      state.errors.push(`HTML: failed to assemble a tag from lines "${snippet}".`);

      for (const line of this.pendingTag.lines) {
        this.pushText(line, state);
      }
    } else {
      const anchorText = this.pendingTag.lines[0]?.text ?? this.pendingTag.base.text;
      const adjusted = this.applyIndentFromText(normalized, anchorText, state);
      if (normalized.type === StrokeType.TEXT) {
        this.pushText(adjusted, state);
      } else {
        this.pushStructured(adjusted, state);
      }
    }

    this.pendingTag = null;
  }

  private pushText(stroke: Stroke, state: CompilationState): void {
    state.output.push({ ...stroke });
  }

  private pushStructured(stroke: Stroke, state: CompilationState): void {
    this.recordStructure(stroke, state);
    state.output.push({ ...stroke });
  }

  private recordStructure(stroke: Stroke, state: CompilationState): void {
    const text = stroke.text.trim();

    if (stroke.type === StrokeType.OPEN) {
      const tag = this.extractOpenTag(text);
      if (!tag) {
        state.errors.push(`HTML: unable to determine tag for line "${stroke.text}".`);
        return;
      }

      if (state.context.available?.tags && state.context.available.tags.size > 0) {
        if (!state.context.available.tags.has(tag)) {
          state.errors.push(`HTML: tag "${tag}" is not allowed in this level.`);
        }
      }

      state.stack.push({ tagName: tag, stroke: { ...stroke } });
      return;
    }

    if (stroke.type === StrokeType.CLOSE) {
      const tag = this.extractCloseTag(text);
      if (!tag) {
        state.errors.push(`HTML: unable to determine closing tag for line "${stroke.text}".`);
        return;
      }

      const frame = state.stack.pop();
      if (!frame) {
        state.errors.push(`HTML: closing tag "${tag}" does not have a matching opening tag.`);
        return;
      }

      if (frame.tagName !== tag) {
        state.errors.push(
          `HTML: expected closing tag </${frame.tagName}> but received </${tag}>.`,
        );
      }
      return;
    }

    if (stroke.type === StrokeType.SELF) {
      const tag = this.extractOpenTag(text);
      if (!tag) {
        state.errors.push(`HTML: unable to determine self-closing tag for "${stroke.text}".`);
      }
    }
  }

  private normalizeTag(stroke: Stroke): Stroke {
    const text = this.cleanTagText(stroke.text);
    const type = text.endsWith('/>') ? StrokeType.SELF : StrokeType.OPEN;
    return { ...stroke, type, text };
  }

  private normalizeClose(stroke: Stroke): Stroke {
    const text = this.cleanTagText(stroke.text);
    return { ...stroke, type: StrokeType.CLOSE, text };
  }

  private normalizeCombinedTag(base: Stroke, combined: string): Stroke | null {
    const text = this.cleanTagText(combined);
    if (!text.startsWith('<')) {
      return null;
    }

    if (text.startsWith('</')) {
      return { ...base, type: StrokeType.CLOSE, text };
    }

    if (text.endsWith('/>')) {
      return { ...base, type: StrokeType.SELF, text };
    }

    return { ...base, type: StrokeType.OPEN, text };
  }

  private cleanTagText(value: string): string {
    // Preserve newlines, only normalize horizontal whitespace
    let normalized = value.replace(/[ \t\f\v]+/g, ' ');
    normalized = normalized.replace(/\s*>/g, '>');
    normalized = normalized.replace(/<\s+/g, '<');
    normalized = normalized.replace(/\s+\/>/g, '/>');
    return normalized.trim();
  }

  private looksLikeTagStart(text: string): boolean {
    return /^<\s*\/?\s*[a-zA-Z]/.test(text);
  }

  private endsTag(text: string): boolean {
    return />\s*$/.test(text) || text.includes('>');
  }

  private extractOpenTag(text: string): string | null {
    const match = text.match(/^<\s*([a-zA-Z0-9-]+)/);
    return match ? match[1].toLowerCase() : null;
  }

  private extractCloseTag(text: string): string | null {
    const match = text.match(/^<\/\s*([a-zA-Z0-9-]+)/);
    return match ? match[1].toLowerCase() : null;
  }

  private applyIndentFromText(stroke: Stroke, originalText: string, state: CompilationState): Stroke {
    if (!originalText) {
      return stroke;
    }

    const indentSize = state.context.indentSize ?? 2;
    const indentUnits = this.countIndentUnits(originalText, indentSize);

    if (indentUnits === 0) {
      return stroke;
    }

    const calculatedDepth = Math.floor(indentUnits / indentSize);
    const maxDepth = state.context.available?.maxDepth;
    const targetDepth = maxDepth !== undefined ? Math.min(calculatedDepth, maxDepth) : calculatedDepth;

    if ((stroke.depth ?? 0) === targetDepth) {
      return stroke;
    }

    return { ...stroke, depth: targetDepth };
  }

  private countIndentUnits(text: string, indentSize: number): number {
    let units = 0;

    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (char === ' ') {
        units += 1;
      } else if (char === '\t') {
        units += indentSize;
      } else if (char === '\u00A0') {
        units += 1;
      } else {
        break;
      }
    }

    return units;
  }
}

class CssStrategy implements LanguageStrategy {
  guard(): boolean {
    return true;
  }

  process(stroke: Stroke, state: CompilationState): void {
    state.output.push({ ...stroke });
  }

  onFinish(_: CompilationState): void { }
}

class JsStrategy implements LanguageStrategy {
  guard(): boolean {
    return true;
  }

  process(stroke: Stroke, state: CompilationState): void {
    state.output.push({ ...stroke });
  }

  onFinish(_: CompilationState): void { }
}

class UnsupportedStrategy implements LanguageStrategy {
  constructor(private lang: LangId) { }

  guard(stroke: Stroke, state: CompilationState): boolean {
    state.errors.push(
      `Language "${LangId[this.lang]}" does not support text mode for stroke "${stroke.text}".`,
    );
    return false;
  }

  process(_: Stroke, __: CompilationState): void { }

  onFinish(_: CompilationState): void { }
}

interface PendingTag {
  base: Stroke;
  lines: Stroke[];
}
