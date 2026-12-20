import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { TextEditorBehaviorService } from 'src/app/services/text-editor-services/text-editor-behavior.service';

/**
 * Расширение TipTap для автоматических правок пробелов
 */
export const SpaceBehaviorExtension = Extension.create({
  name: 'spaceBehavior',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('spaceBehavior'),
        appendTransaction: (transactions, oldState, newState) => {
          // Проверяем, был ли ввод текста
          const tr = transactions.find(t => t.docChanged);
          if (!tr) return null;

          const behaviorService = this.options.behaviorService;
          if (!behaviorService) return null;

          const { doc } = newState;
          let modified = false;
          const newTr = newState.tr;

          // Обрабатываем все текстовые ноды в документе
          doc.descendants((node, pos) => {
            if (node.isText && node.text) {
              // Обрабатываем текст через сервис поведения
              const editorMock = {
                state: newState,
                schema: newState.schema,
              } as any;
              
              const processedText = behaviorService.processTextInput(node.text, editorMock);
              
              if (processedText !== node.text) {
                modified = true;
                newTr.replaceWith(
                  pos,
                  pos + node.nodeSize,
                  newState.schema.text(processedText, node.marks)
                );
              }
            }
          });

          return modified ? newTr : null;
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
