import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { ReplaceStep, ReplaceAroundStep } from '@tiptap/pm/transform';
import { AutoReplaceService } from 'src/app/services/text-editor-services/auto-replace.service';

/**
 * Расширение TipTap для автозамены символов при вводе текста
 */
export const AutoReplaceExtension = Extension.create({
  name: 'autoReplace',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('autoReplace'),
        appendTransaction: (transactions, oldState, newState) => {
          // Проверяем, был ли ввод текста
          const tr = transactions.find(t => t.docChanged);
          if (!tr) return null;

          const autoReplaceService = this.options.autoReplaceService;
          if (!autoReplaceService) return null;

          // Находим позицию последнего изменения
          let lastPos = -1;
          let lastText = '';
          
          // Проходим по всем шагам в транзакции
          tr.steps.forEach((step: Step) => {
            // Проверяем, является ли шаг заменой текста
            if (step instanceof ReplaceStep) {
              const map = tr.mapping;
              // Получаем позицию после применения шага
              const mappedFrom = map.map(step.from);
              const mappedTo = map.map(step.to);
              
              // Получаем узел из нового состояния
              const node = newState.doc.nodeAt(mappedFrom);
              if (node && node.isText) {
                lastPos = mappedFrom;
                lastText = node.text;
              }
            }
          });

          // Если нашли текст для обработки
          if (lastPos >= 0 && lastText && lastText.length > 0) {
            // Обрабатываем последние несколько символов для автозамены
            const textToCheck = lastText.slice(Math.max(0, lastText.length - 10));
            const replaceResult = autoReplaceService.applyAutoReplace(textToCheck);
            
            if (replaceResult.replacedText !== textToCheck) {
              // Создаем транзакцию для замены
              const newTr = newState.tr;
              const node = newState.doc.nodeAt(lastPos);
              
              if (node && node.isText) {
                // Вычисляем полный текст с заменой
                const textBefore = lastText.slice(0, Math.max(0, lastText.length - textToCheck.length));
                const fullText = textBefore + replaceResult.replacedText;
                
                // Заменяем текст
                newTr.replaceWith(
                  lastPos,
                  lastPos + node.nodeSize,
                  newState.schema.text(fullText, node.marks)
                );
                
                return newTr.docChanged ? newTr : null;
              }
            }
          }

          return null;
        },
      }),
    ];
  },

  addOptions() {
    return {
      autoReplaceService: null as AutoReplaceService | null,
    };
  },
});
