import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';
import { ReplaceStep } from '@tiptap/pm/transform';
import { ListBehaviorService } from 'src/app/services/text-editor-services/list-behavior.service';

/**
 * Расширение TipTap для автоматического форматирования списков
 */
export const ListAutoFormatExtension = Extension.create({
  name: 'listAutoFormat',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('listAutoFormat'),
        appendTransaction: (transactions, oldState, newState) => {
          const tr = transactions.find(t => t.docChanged);
          if (!tr) return null;

          const listService = this.options.listBehaviorService;
          if (!listService) return null;

          // Находим позицию последнего ввода
          let lastPos = -1;
          let lastText = '';

          tr.steps.forEach((step: Step) => {
            if (step instanceof ReplaceStep) {
              const map = tr.mapping;
              const mappedFrom = map.map(step.from);
              const node = newState.doc.nodeAt(mappedFrom);
              if (node && node.isText) {
                lastPos = mappedFrom;
                lastText = node.text;
              }
            }
          });

          // Проверяем, должен ли текст автоматически превратиться в список
          if (lastPos >= 0 && lastText) {
            const listCheck = listService.shouldAutoFormatAsList(lastText);
            
            if (listCheck.shouldFormat) {
              const newTr = newState.tr;
              
              // Получаем позицию начала параграфа
              const $pos = newState.doc.resolve(lastPos);
              const paragraph = $pos.node();
              
              if (paragraph && paragraph.type.name === 'paragraph') {
                // Определяем тип списка и создаем его
                if (listCheck.type === 'ordered') {
                  // Преобразуем в нумерованный список
                  const listItem = newState.schema.nodes['listItem'].create();
                  const orderedList = newState.schema.nodes['orderedList'].create(null, [listItem]);
                  // Заменяем параграф на список
                  // Это упрощенная логика, в реальности нужно правильно обрабатывать структуру
                } else if (listCheck.type === 'bullet') {
                  // Преобразуем в маркированный список
                  const listItem = newState.schema.nodes['listItem'].create();
                  const bulletList = newState.schema.nodes['bulletList'].create(null, [listItem]);
                }
              }
              
              return newTr.docChanged ? newTr : null;
            }
          }

          return null;
        },
      }),
    ];
  },

  addOptions() {
    return {
      listBehaviorService: null as ListBehaviorService | null,
    };
  },
});

