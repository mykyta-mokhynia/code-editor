import { Injectable } from '@angular/core';
import { LangId } from 'src/app/types/enums/coding-languages.enum';

export interface AutoCompleteContext {
  key: string;
  langId: LangId;
  beforeText: string;
  afterText: string;
  selectionText: string;
}

export interface AutoCompleteResult {
  insertedText: string;
  caretOffset: number;
}

@Injectable({
  providedIn: 'root',
})
export class AutoCompleteService {
  private readonly pairedCharacters = new Map<string, string>([
    ['{', '}'],
    ['[', ']'],
    ['(', ')'],
    ['"', '"'],
    ["'", "'"],
    ['`', '`'],
  ]);

  private readonly voidHtmlTags = new Set<string>([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'param',
    'source',
    'track',
    'wbr',
  ]);

  getAutoComplete(context: AutoCompleteContext): AutoCompleteResult | null {
    if (!context?.key || context.key.length !== 1) {
      return null;
    }

    if (context.langId === LangId.HTML && context.key === '>') {
      const tagName = this.detectPendingHtmlTag(context.beforeText);
      if (tagName) {
        // Проверяем, нет ли уже закрывающего тега после курсора
        if (!this.hasClosingTag(context.afterText, tagName)) {
          const result = {
            insertedText: `></${tagName}>`,
            caretOffset: 1,
          };
          console.log('[AutoComplete] HTML tag autocomplete:', {
            tagName,
            beforeText: context.beforeText.slice(-50), // Последние 50 символов
            afterText: context.afterText.slice(0, 50), // Первые 50 символов
            insertedText: result.insertedText,
          });
          return result;
        } else {
          console.log('[AutoComplete] HTML tag autocomplete skipped - closing tag already exists:', {
            tagName,
            afterText: context.afterText.slice(0, 50),
          });
        }
      }
    }

    const closingPair = this.pairedCharacters.get(context.key);
    if (closingPair && this.shouldInsertPair(context)) {
      const result = this.buildPairResult(context, context.key, closingPair);
      console.log('[AutoComplete] Paired character autocomplete:', {
        opening: context.key,
        closing: closingPair,
        beforeText: context.beforeText.slice(-30),
        afterText: context.afterText.slice(0, 30),
        insertedText: result.insertedText,
        hasSelection: !!context.selectionText,
      });
      return result;
    }

    return null;
  }

  private shouldInsertPair(context: AutoCompleteContext): boolean {
    if (!context.selectionText && context.afterText.startsWith(context.key)) {
      // Already have matching char ahead (e.g. quotes) – allow default behavior
      return false;
    }

    if ((context.key === '"' || context.key === "'" || context.key === '`') && context.beforeText.endsWith('\\')) {
      return false;
    }

    return true;
  }

  private buildPairResult(
    context: AutoCompleteContext,
    opening: string,
    closing: string
  ): AutoCompleteResult {
    const selection = context.selectionText ?? '';
    if (selection.length) {
      const insertedText = `${opening}${selection}${closing}`;
      return {
        insertedText,
        caretOffset: insertedText.length,
      };
    }

    return {
      insertedText: `${opening}${closing}`,
      caretOffset: 1,
    };
  }

  private detectPendingHtmlTag(beforeText: string): string | null {
    if (!beforeText) {
      return null;
    }

    const lastLt = beforeText.lastIndexOf('<');
    if (lastLt === -1) {
      return null;
    }

    const snippet = beforeText.slice(lastLt);
    if (snippet.includes('>')) {
      return null;
    }
    if (/^<\/|^<!|^<\?/.test(snippet)) {
      return null;
    }

    const tagMatch = snippet.match(/^<\s*([a-zA-Z][\w-]*)/);
    if (!tagMatch) {
      return null;
    }

    const tagName = tagMatch[1].toLowerCase();
    if (this.voidHtmlTags.has(tagName)) {
      return null;
    }

    if (/\/\s*$/.test(snippet)) {
      return null;
    }

    return tagName;
  }

  /**
   * Проверяет, есть ли уже закрывающий тег для указанного тега после курсора
   * @param afterText Текст после курсора
   * @param tagName Имя тега для проверки
   * @returns true, если закрывающий тег уже существует
   */
  private hasClosingTag(afterText: string, tagName: string): boolean {
    if (!afterText || !tagName) {
      return false;
    }

    // Ищем закрывающий тег </tagName> в начале afterText
    // Учитываем возможные пробелы и переносы строк
    const closingTagPattern = new RegExp(`^\\s*<\\s*\\/\\s*${tagName}\\s*>`, 'i');
    return closingTagPattern.test(afterText);
  }
}


