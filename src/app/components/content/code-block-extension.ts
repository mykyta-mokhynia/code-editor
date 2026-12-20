import { Node, mergeAttributes } from '@tiptap/core';

export interface CodeBlockOptions {
  HTMLAttributes: Record<string, any>;
  highlight?: (text: string, language: string) => string;
}

export const CodeBlock = Node.create<CodeBlockOptions>({
  name: 'codeBlock',

  addOptions() {
    return {
      HTMLAttributes: {},
      highlight: undefined as ((text: string, language: string) => string) | undefined,
    };
  },

  content: 'text*',

  marks: '',

  group: 'block',

  code: true,

  defining: true,

  addAttributes() {
    return {
      langId: {
        default: 1, // HTML по умолчанию
        parseHTML: element => {
          const langId = element.getAttribute('data-lang-id');
          return langId ? parseInt(langId, 10) : 1;
        },
        renderHTML: attributes => {
          if (!attributes['langId']) {
            return {};
          }
          return {
            'data-lang-id': attributes['langId'],
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'pre[data-lang-id]',
        preserveWhitespace: 'full',
      },
      {
        tag: 'pre',
        preserveWhitespace: 'full',
      },
    ];
  },

  renderHTML({ node, HTMLAttributes }) {
    // Используется для сериализации при сохранении
    // Должна быть простая структура, чтобы избежать дублирования при парсинге
    return [
      'pre',
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        'data-lang-id': node.attrs['langId'] || 1,
      }),
      0, // контент узла (текст code-block)
    ];
  },

  addNodeView() {
    return ({ node, HTMLAttributes, editor }) => {
      const isEditable = editor.isEditable;
      
      // Создаем структуру DOM вручную
      const container = document.createElement('pre');
      container.className = 'code-block-container';
      let currentLangId = node.attrs['langId'] || 1;
      let currentNode = node;
      container.setAttribute('data-lang-id', String(currentLangId));
      container.setAttribute('data-editable', isEditable ? 'true' : 'false');
      
      // Применяем HTMLAttributes
      Object.entries(mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)).forEach(([key, value]) => {
        if (key === 'class') {
          container.className += ' ' + value;
        } else if (key !== 'data-lang-id') {
          container.setAttribute(key, String(value));
        }
      });

      const wrapper = document.createElement('div');
      wrapper.className = 'code-block-wrapper';

      const header = document.createElement('div');
      header.className = 'code-block-header';

      const languageName = document.createElement('span');
      languageName.className = 'code-block-language-name';

      const copyButton = document.createElement('button');
      copyButton.type = 'button';
      copyButton.className = 'code-block-copy';
      copyButton.textContent = 'Copy';

      const overlay = document.createElement('code');
      overlay.className = 'code-block-overlay';

      const content = document.createElement('code');
      content.className = 'code-block-content';
      content.contentEditable = isEditable ? 'true' : 'false';
      content.setAttribute('spellcheck', 'false');

      header.appendChild(languageName);
      header.appendChild(copyButton);
      wrapper.appendChild(overlay);
      wrapper.appendChild(content);
      container.appendChild(header);
      container.appendChild(wrapper);

      const copyCodeText = async (): Promise<void> => {
        const text = (currentNode.textContent || '').trim();
        if (!text) {
          copyButton.textContent = 'Empty';
          window.setTimeout(() => {
            copyButton.textContent = 'Copy';
          }, 900);
          return;
        }
        try {
          await navigator.clipboard.writeText(text);
          copyButton.textContent = 'Copied';
        } catch {
          const textarea = document.createElement('textarea');
          textarea.value = text;
          textarea.setAttribute('readonly', 'true');
          textarea.style.position = 'fixed';
          textarea.style.opacity = '0';
          document.body.append(textarea);
          textarea.select();
          document.execCommand('copy');
          textarea.remove();
          copyButton.textContent = 'Copied';
        }
        window.setTimeout(() => {
          copyButton.textContent = 'Copy';
        }, 900);
      };

      header.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });
      copyButton.addEventListener('click', () => {
        void copyCodeText();
      });

      // Функция обновления overlay
      const updateOverlay = (updatedNode: any) => {
        currentNode = updatedNode;
        const text = updatedNode.textContent || '';
        const currentLangId = updatedNode.attrs['langId'] || 1;
        const language = currentLangId === 2 ? 'css' : currentLangId === 3 ? 'javascript' : 'html';
        overlay.classList.add('hljs');
        overlay.classList.remove('language-html', 'language-css', 'language-javascript');
        overlay.classList.add(`language-${language}`);
        content.classList.remove('language-html', 'language-css', 'language-javascript');
        content.classList.add(`language-${language}`);
        
        // Устанавливаем label для badge
        const label = currentLangId === 2 ? 'CSS' : currentLangId === 3 ? 'JavaScript' : 'HTML';
        languageName.textContent = label;
        container.setAttribute('data-lang-label', label);
        
        if (!text.trim()) {
          overlay.innerHTML = '';
          overlay.removeAttribute('data-filled');
          content.classList.add('overlay-empty');
          return;
        }

        try {
          // Получаем highlight функцию из опций extension
          const highlightFn = this.options.highlight;
          if (!highlightFn) {
            // Fallback: просто экранируем текст
            overlay.innerHTML = text
              .replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;');
            return;
          }

          // Делаем highlight
          const highlighted = highlightFn(text, language);
          overlay.innerHTML = highlighted;
          overlay.setAttribute('data-filled', 'true');
          content.classList.remove('overlay-empty');
        } catch (error) {
          // В случае ошибки просто очищаем overlay
          overlay.innerHTML = '';
          overlay.removeAttribute('data-filled');
          content.classList.add('overlay-empty');
        }
      };

      // Первичный рендер
      updateOverlay(node);

      return {
        dom: container,
        contentDOM: content, // ProseMirror управляет только этим элементом
        
        // Обновление при изменении ноды
        update(updatedNode: any) {
          if (updatedNode.type !== node.type) {
            return false;
          }
          
          // Обновляем data-lang-id если изменился
          const newLangId = updatedNode.attrs['langId'] || 1;
          if (newLangId !== currentLangId) {
            container.setAttribute('data-lang-id', String(newLangId));
            currentLangId = newLangId;
          }
          
          // Обновляем overlay
          updateOverlay(updatedNode);
          return true;
        },
      };
    };
  },

  addCommands() {
    const resolveLangId = (value: unknown): number => {
      if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
      }
      if (typeof value !== 'string') {
        return 1;
      }
      const normalized = value.trim().toLowerCase();
      if (!normalized) {
        return 1;
      }
      if (normalized === 'css' || normalized === 'scss' || normalized === 'less' || normalized === 'sass') {
        return 2;
      }
      if (
        normalized === 'js' ||
        normalized === 'javascript' ||
        normalized === 'ts' ||
        normalized === 'typescript' ||
        normalized === 'json' ||
        normalized === 'sql' ||
        normalized === 'bash' ||
        normalized === 'sh' ||
        normalized === 'zsh' ||
        normalized === 'plaintext' ||
        normalized === 'text'
      ) {
        return 3;
      }
      return 1;
    };

    return {
      setCodeBlock:
        (attributes?: { langId?: number } | { language?: string }) =>
        ({ commands }: { commands: any }) => {
          let attrs: { langId: number } = { langId: 1 };
          if (attributes && 'langId' in attributes) {
            attrs = { langId: resolveLangId(attributes.langId) };
          } else if (attributes && 'language' in attributes) {
            attrs = { langId: resolveLangId(attributes.language) };
          }
          return commands.setNode(this.name, attrs);
        },
      toggleCodeBlock:
        (attributes?: { langId?: number } | { language?: string }) =>
        ({ commands }: { commands: any }) => {
          let attrs: { langId: number } = { langId: 1 };
          if (attributes && 'langId' in attributes) {
            attrs = { langId: resolveLangId(attributes.langId) };
          } else if (attributes && 'language' in attributes) {
            attrs = { langId: resolveLangId(attributes.language) };
          }
          return commands.toggleNode(this.name, 'paragraph', attrs);
        },
    } as any; // Используем as any для обхода конфликта типов
  },

  addKeyboardShortcuts() {
    return {
      'Mod-Alt-c': () => this.editor.commands.toggleCodeBlock(),
    };
  },
});

