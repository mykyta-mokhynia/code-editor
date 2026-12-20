import { createLowlight } from 'lowlight';
import type { LanguageFn } from 'highlight.js';
import hljs from 'highlight.js/lib/core';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
// Не импортируем xml и markdown - они имеют проблемные регулярные выражения
import bash from 'highlight.js/lib/languages/bash';
import sql from 'highlight.js/lib/languages/sql';
import java from 'highlight.js/lib/languages/java';
import csharp from 'highlight.js/lib/languages/csharp';
import cpp from 'highlight.js/lib/languages/cpp';
import php from 'highlight.js/lib/languages/php';
import ruby from 'highlight.js/lib/languages/ruby';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import plaintext from 'highlight.js/lib/languages/plaintext';

type LowlightInstance = ReturnType<typeof createLowlight>;
type HighlightFn = LowlightInstance['highlight'];
type HighlightResult = ReturnType<HighlightFn>;

/**
 * Creates a lowlight instance with all required languages registered
 * and wraps highlight calls so syntax errors in highlight.js fall back
 * to plaintext instead of breaking the editor.
 */
export function createSafeLowlight(): LowlightInstance {
  const lowlight = createLowlight();

  // Языки, которые работают без подсветки синтаксиса (из-за проблем с regex в highlight.js)
  // Но сохраняют свое имя для семантики - будут отображаться как plaintext
  const noHighlightLanguages = new Set(['html', 'xml', 'markdown']);

  // Сначала регистрируем plaintext, чтобы использовать его как fallback
  try {
    lowlight.register('plaintext', plaintext);
  } catch (error) {
    console.warn('[lowlight] Failed to register plaintext fallback.', error);
  }

  const languages: Array<[string, LanguageFn]> = [
    // Основные языки - только те, которые точно работают
    ['javascript', javascript],
    ['typescript', typescript],
    ['python', python],
    ['css', css],
    ['json', json],
    ['bash', bash],
    ['sql', sql],
    ['java', java],
    ['csharp', csharp],
    ['cpp', cpp],
    ['php', php],
    ['ruby', ruby],
    ['go', go],
    ['rust', rust],
  ];

  // Регистрируем только безопасные языки
  languages.forEach(([name, grammar]) => {
    if (noHighlightLanguages.has(name)) {
      // Пропускаем языки без подсветки - они будут использовать plaintext рендеринг
      return;
    }
    
    try {
      lowlight.register(name, grammar);
    } catch (error) {
      console.warn(`[lowlight] Failed to register "${name}", will use plaintext.`, error);
    }
  });

  // Для языков без подсветки регистрируем как алиасы к plaintext
  // Это позволяет сохранять их имена, но использовать plaintext рендеринг
  noHighlightLanguages.forEach((lang) => {
    try {
      // Не регистрируем, просто будем обрабатывать в highlight обертке
    } catch (error) {
      // Игнорируем ошибки
    }
  });

  try {
    hljs.configure({ ignoreUnescapedHTML: true });
  } catch (error) {
    console.warn('[lowlight] Failed to configure highlight.js options.', error);
  }

  const originalHighlight = lowlight.highlight.bind(lowlight) as HighlightFn;

  // Полностью переопределяем highlight для безопасной работы
  lowlight.highlight = ((language: string, value: string, options?: unknown): HighlightResult => {
    const normalized = (language || '').toLowerCase().trim();

    // Проверяем валидность языка
    if (!normalized || normalized === 'plaintext') {
      return highlightAsPlainText(originalHighlight, value, options, language);
    }

    // ДЛЯ ЯЗЫКОВ БЕЗ ПОДСВЕТКИ: сразу возвращаем plaintext рендеринг БЕЗ ВЫЗОВА highlight.js
    // Это критически важно, чтобы избежать ошибок компиляции regex
    // Но сохраняем оригинальное имя языка для семантики
    if (noHighlightLanguages.has(normalized)) {
      // Сразу возвращаем простой результат без обращения к highlight.js
      // Но сохраняем оригинальное имя языка
      return {
        type: 'root',
        children: [{ type: 'text', value }],
        data: { language: language || normalized, relevance: 0 },
      } as HighlightResult;
    }

    // Для остальных языков пробуем подсветку с fallback
    try {
      return originalHighlight(language, value, options);
    } catch (error) {
      console.warn(
        `[lowlight] Failed to highlight "${language}", falling back to plaintext.`,
        error
      );
      return highlightAsPlainText(originalHighlight, value, options, language);
    }
  }) as HighlightFn;

  return lowlight;
}

function highlightAsPlainText(
  originalHighlight: HighlightFn,
  value: string,
  options?: unknown,
  requestedLanguage?: string
): HighlightResult {
  // Создаем простой результат без подсветки синтаксиса
  // Просто возвращаем текст как есть, но в структуре, которую ожидает lowlight
  return {
    type: 'root',
    children: [{ type: 'text', value }],
    data: { language: requestedLanguage || 'plaintext', relevance: 0 },
  } as HighlightResult;
}

