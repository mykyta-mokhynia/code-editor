import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';

/**
 * Расширение TipTap для обработки вставки текста
 * ВАЖНО: Полностью пропускает обработку вставки в code blocks - позволяет CodeBlockLowlight обработать стандартным способом
 */
export const PasteBehaviorExtension = Extension.create({
  name: 'pasteBehavior',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('pasteBehavior'),
        // Низкий приоритет, чтобы CodeBlockLowlight обрабатывал раньше
        priority: 100,
        props: {
          // Перехватываем вставку HTML - ПОЛНОСТЬЮ пропускаем code blocks
          transformPastedHTML: (html: string, view: any): string => {
            // Проверяем, находится ли курсор внутри code block или inline code
            const { state } = view;
            const { selection } = state;
            const $pos = selection.$from;
            
            // Проверяем, находится ли курсор в code block
            let isInCodeBlock = false;
            
            try {
              // Проверяем marks (для inline code)
              const marks = $pos.marks();
              if (marks && marks.length > 0) {
                isInCodeBlock = marks.some((mark: any) => mark && mark.type && mark.type.name === 'code');
              }
              
              // Проверяем родительские ноды (для code block)
              if (!isInCodeBlock) {
                for (let i = $pos.depth; i > 0; i--) {
                  const node = $pos.node(i);
                  if (node && node.type && (node.type.name === 'codeBlock')) {
                    isInCodeBlock = true;
                    break;
                  }
                }
              }
            } catch (e) {
              // Игнорируем ошибки
            }
            
            // КРИТИЧНО: Если в code block, НЕ перехватываем обработку
            // Возвращаем undefined, чтобы TipTap CodeBlockLowlight мог обработать через стандартные механизмы
            if (isInCodeBlock) {
              // Используем Object.defineProperty чтобы вернуть undefined без перехвата
              // Но TipTap может не понимать undefined, поэтому просто не обрабатываем
              return html; // Возвращаем как есть, НО без обработки через сервис
            }

            // Вне code blocks обрабатываем HTML через сервис
            const pasteService = this.options.pasteBehaviorService;
            if (!pasteService) return html;

            const result = pasteService.processNormalPaste(html, html);
            return result.processedHtml || result.processedText || html;
          },

          // Перехватываем вставку текста - ПОЛНОСТЬЮ пропускаем code blocks
          transformPastedText: (text: string, view: any): string => {
            // Проверяем, находится ли курсор внутри code block
            const { state } = view;
            const { selection } = state;
            const $pos = selection.$from;
            
            // Проверяем, находится ли курсор в code block
            let isInCodeBlock = false;
            
            try {
              // Проверяем marks (для inline code)
              const marks = $pos.marks();
              if (marks && marks.length > 0) {
                isInCodeBlock = marks.some((mark: any) => mark && mark.type && mark.type.name === 'code');
              }
              
              // Проверяем родительские ноды (для code block)
              if (!isInCodeBlock) {
                for (let i = $pos.depth; i > 0; i--) {
                  const node = $pos.node(i);
                  if (node && node.type && (node.type.name === 'codeBlock')) {
                    isInCodeBlock = true;
                    break;
                  }
                }
              }
            } catch (e) {
              // Игнорируем ошибки
            }
            
            // КРИТИЧНО: Если в code block, НЕ перехватываем обработку
            // Возвращаем текст как есть, чтобы TipTap CodeBlockLowlight мог обработать через стандартные механизмы
            if (isInCodeBlock) {
              return text; // Возвращаем как есть, НО без обработки через сервис
            }

            // Обрабатываем текст только вне code blocks
            const pasteService = this.options.pasteBehaviorService;
            if (!pasteService) return text;

            return pasteService.processPlainTextPaste(text);
          },
        },
      }),
    ];
  },

  addOptions() {
    return {
      pasteBehaviorService: null as any, // PasteBehaviorService
    };
  },
});
