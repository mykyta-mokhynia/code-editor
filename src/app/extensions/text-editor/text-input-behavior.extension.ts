import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { ReplaceStep } from '@tiptap/pm/transform';
import { TextEditorBehaviorService } from 'src/app/services/text-editor-services/text-editor-behavior.service';

/**
 * Главное расширение TipTap для обработки ввода текста
 * Координирует работу всех поведенческих сервисов
 */
export const TextInputBehaviorExtension = Extension.create({
  name: 'textInputBehavior',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('textInputBehavior'),
        appendTransaction: (transactions, oldState, newState) => {
          // Проверяем, был ли ввод текста
          const inputTransaction = transactions.find(tr => tr.docChanged);

          if (!inputTransaction) return null;

          const behaviorService = this.options.behaviorService;
          if (!behaviorService) return null;

          // Находим измененные текстовые ноды
          let modified = false;
          const tr = newState.tr;

          // Проходим по всему документу и обрабатываем текстовые ноды
          newState.doc.descendants((node, pos) => {
            if (node.isText && node.text && node.text.length > 0) {
              // Обрабатываем текст через главный сервис
              // Создаем временный объект редактора для передачи в сервис
              const editorMock = {
                state: newState,
                schema: newState.schema,
              } as any;

              const processedText = behaviorService.processTextInput(node.text, editorMock);

              if (processedText !== node.text) {
                modified = true;
                tr.replaceWith(
                  pos,
                  pos + node.nodeSize,
                  newState.schema.text(processedText, node.marks)
                );
              }
            }
          });

          return modified ? tr : null;
        },
      }),
    ];
  },

  addOptions() {
    return {
      behaviorService: null as TextEditorBehaviorService | null,
    };
  },
});
