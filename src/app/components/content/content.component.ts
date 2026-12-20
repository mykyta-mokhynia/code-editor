import { CommonModule } from '@angular/common';
import { Component, ElementRef, EventEmitter, HostListener, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Editor, JSONContent } from '@tiptap/core';
import Color from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import Underline from '@tiptap/extension-underline';
import { TextSelection } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import { CodeBlock } from './code-block-extension';
import { LangId } from 'src/app/types/enums/coding-languages.enum';
import { HighlightCacheService } from 'src/app/services/code-editor-services/highlight-cache.service';

type HeadingValue = 'paragraph' | 'h1' | 'h2' | 'h3';
type AlignValue = 'left' | 'center' | 'right' | 'justify';
type FormatAction = 'bold' | 'italic' | 'underline' | 'strike' | 'inlineCode';
type ListAction = 'orderedList' | 'bulletList';
type ActionOption = 'undo' | 'redo' | 'clearDraft';
type ToolbarIconName =
  | 'chevronDown'
  | 'listOrdered'
  | 'listBullet'
  | 'alignLeft'
  | 'alignCenter'
  | 'alignRight'
  | 'alignJustify'
  | 'plus'
  | 'undo'
  | 'redo'
  | 'trash'
  | 'blockquote'
  | 'rule';

type ToolbarIcon = {
  viewBox: string;
  paths: string[];
};

@Component({
  selector: 'content',
  templateUrl: './content.component.html',
  styleUrls: ['./content.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule],
})
export class ContentComponent implements OnInit, OnChanges, OnDestroy {
  @Input() content: string | null = null;
  @Input() editorMode = false;
  @Input() draftKey: string | null = null;
  @Output() contentChange = new EventEmitter<string>();

  @ViewChild('contentEditorElement') contentEditorElement?: ElementRef;

  editor: Editor | null = null;

  currentLangId: LangId = LangId.HTML;
  headingMenuOpen = false;
  formatMenuOpen = false;
  alignMenuOpen = false;
  insertMenuOpen = false;
  colorMenuOpen = false;
  listMenuOpen = false;
  actionsMenuOpen = false;
  isMobileToolbar = false;
  readonly textColors = [
    '#111827', '#6b7280', '#9ca3af', '#ef4444', '#f97316', '#f59e0b', '#84cc16',
    '#22c55e', '#10b981', '#14b8a6', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6',
    '#a855f7', '#d946ef', '#ec4899', '#f43f5e',
  ] as const;
  readonly highlightColors = ['#fef08a', '#fde68a', '#fdba74', '#86efac', '#99f6e4', '#bfdbfe', '#fbcfe8'] as const;
  readonly headingOptions: Array<{ value: HeadingValue; label: string; shortcut: string }> = [
    { value: 'paragraph', label: 'Normal text', shortcut: 'Mod+Alt+0' },
    { value: 'h1', label: 'Heading 1', shortcut: 'Mod+Alt+1' },
    { value: 'h2', label: 'Heading 2', shortcut: 'Mod+Alt+2' },
    { value: 'h3', label: 'Heading 3', shortcut: 'Mod+Alt+3' },
  ];
  readonly formatOptions: Array<{ action: FormatAction; label: string; shortcut: string; mobileOnly?: boolean }> = [
    { action: 'bold', label: 'Bold', shortcut: 'Mod+B', mobileOnly: true },
    { action: 'italic', label: 'Italic', shortcut: 'Mod+I', mobileOnly: true },
    { action: 'underline', label: 'Underline', shortcut: 'Mod+U' },
    { action: 'strike', label: 'Strikethrough', shortcut: 'Mod+Shift+X' },
    { action: 'inlineCode', label: 'Inline code', shortcut: 'Mod+E' },
  ];
  readonly listOptions: Array<{ action: ListAction; label: string; shortcut: string }> = [
    { action: 'orderedList', label: 'Numbered list', shortcut: 'Mod+Shift+7' },
    { action: 'bulletList', label: 'Bulleted list', shortcut: 'Mod+Shift+8' },
  ];
  readonly actionOptions: Array<{ action: ActionOption; label: string; shortcut?: string }> = [
    { action: 'undo', label: 'Undo', shortcut: 'Mod+Z' },
    { action: 'redo', label: 'Redo', shortcut: 'Mod+Shift+Z' },
    { action: 'clearDraft', label: 'Clear draft' },
  ];
  readonly alignOptions: Array<{ value: AlignValue; label: string; shortcut: string; icon: ToolbarIconName }> = [
    { value: 'left', label: 'Align left', shortcut: 'Mod+Alt+L', icon: 'alignLeft' },
    { value: 'center', label: 'Align center', shortcut: 'Mod+Alt+C', icon: 'alignCenter' },
    { value: 'right', label: 'Align right', shortcut: 'Mod+Alt+R', icon: 'alignRight' },
    { value: 'justify', label: 'Justify', shortcut: 'Mod+Alt+J', icon: 'alignJustify' },
  ];
  readonly codeBlockInsertOptions: Array<{ label: string; langId: LangId; slash: string }> = [
    { label: 'Code block (HTML)', langId: LangId.HTML, slash: '/code html' },
    { label: 'Code block (CSS)', langId: LangId.CSS, slash: '/code css' },
    { label: 'Code block (JavaScript)', langId: LangId.JS, slash: '/code js' },
  ];
  readonly toolbarIcons: Record<ToolbarIconName, ToolbarIcon> = {
    chevronDown: { viewBox: '0 0 24 24', paths: ['m6 9 6 6 6-6'] },
    listOrdered: { viewBox: '0 0 24 24', paths: ['M10 6h10', 'M10 12h10', 'M10 18h10', 'M4 6h2', 'M4 12h2', 'M4 18h2'] },
    listBullet: { viewBox: '0 0 24 24', paths: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h1.5', 'M4 12h1.5', 'M4 18h1.5'] },
    alignLeft: { viewBox: '0 0 24 24', paths: ['M4 6h16', 'M4 10h10', 'M4 14h16', 'M4 18h10'] },
    alignCenter: { viewBox: '0 0 24 24', paths: ['M4 6h16', 'M7 10h10', 'M4 14h16', 'M7 18h10'] },
    alignRight: { viewBox: '0 0 24 24', paths: ['M4 6h16', 'M10 10h10', 'M4 14h16', 'M10 18h10'] },
    alignJustify: { viewBox: '0 0 24 24', paths: ['M4 6h16', 'M4 10h16', 'M4 14h16', 'M4 18h16'] },
    plus: { viewBox: '0 0 24 24', paths: ['M12 5v14', 'M5 12h14'] },
    undo: { viewBox: '0 0 24 24', paths: ['M9 8 5 12l4 4', 'M5 12h8a6 6 0 0 1 6 6'] },
    redo: { viewBox: '0 0 24 24', paths: ['m15 8 4 4-4 4', 'M19 12h-8a6 6 0 0 0-6 6'] },
    trash: { viewBox: '0 0 24 24', paths: ['M4 7h16', 'M9 7V4h6v3', 'M7 7l1 13h8l1-13', 'M10 11v6', 'M14 11v6'] },
    blockquote: { viewBox: '0 0 24 24', paths: ['M6 17H10L12 13V7H6V13H9L7.5 16H6V17ZM14 17H18L20 13V7H14V13H17L15.5 16H14V17Z'] },
    rule: { viewBox: '0 0 24 24', paths: ['M4 11H20V13H4V11Z'] },
  };
  editorMounted = false;
  private previousContent: string | null = null;
  private isApplyingExternalChange = false;
  private toolbarSelection: { from: number; to: number } | null = null;
  private static readonly DRAFT_PREFIX = 'editor:content:draft:v1:';
  private static readonly CODE_LANGUAGE_ALIASES: Record<string, LangId> = {
    html: LangId.HTML,
    htm: LangId.HTML,
    xml: LangId.HTML,
    css: LangId.CSS,
    scss: LangId.CSS,
    less: LangId.CSS,
    sass: LangId.CSS,
    js: LangId.JS,
    javascript: LangId.JS,
    ts: LangId.JS,
    typescript: LangId.JS,
    json: LangId.JS,
    sql: LangId.JS,
    bash: LangId.JS,
    sh: LangId.JS,
    zsh: LangId.JS,
    plaintext: LangId.JS,
    text: LangId.JS,
    plain: LangId.JS,
    txt: LangId.JS,
  };

  constructor(private highlightCache: HighlightCacheService) {}

  ngOnInit(): void {
    this.updateMobileToolbarState();
    setTimeout(() => this.initEditor(), 0);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['content'] && !changes['content'].firstChange) {
      const newContent = changes['content'].currentValue;
      if (newContent !== this.previousContent && !this.isApplyingExternalChange) {
        this.previousContent = newContent;
        if (this.editor) {
          const currentContent = this.editor.getHTML();
          const normalizedNewContent = newContent || '<p></p>';
          if (currentContent !== normalizedNewContent) {
            this.setContent(normalizedNewContent);
          }
        } else {
          setTimeout(() => {
            if (this.editor && normalizedCompare(this.editor.getHTML(), newContent || '<p></p') === false) {
              this.setContent(newContent || '<p></p>');
            }
          }, 100);
        }
      }
    }

    if (changes['editorMode'] && !changes['editorMode'].firstChange) {
      this.editor?.setEditable(this.editorMode);
    }
  }

  ngOnDestroy(): void {
    this.destroyEditor();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element)) {
      this.closeAllMenus();
      return;
    }
    if (!target.closest('.toolbar')) {
      this.closeAllMenus();
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateMobileToolbarState();
  }

  private initEditor(): void {
    if (!this.contentEditorElement || this.editor) return;

    const initialContent = this.resolveInitialContent();

    this.editor = new Editor({
      element: this.contentEditorElement.nativeElement,
      content: initialContent,
      editable: this.editorMode,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
        }),
        CodeBlock.configure({
          highlight: (text: string, language: string) => {
            return this.highlightCache.highlight(text, language);
          },
        }),
        Underline,
        TextAlign.configure({
          types: ['heading', 'paragraph'],
        }),
        TextStyle,
        Color,
        Highlight.configure({ multicolor: true }),
        TaskList,
        TaskItem.configure({
          nested: true,
        }),
        Placeholder.configure({
          placeholder: this.editorMode ? 'Start typing the content…' : '',
        }),
      ],
      editorProps: {
        attributes: {
          class: 'tiptap-editor',
        },
        handleKeyDown: (_view, event) => this.handleEditorKeyDown(event),
        handlePaste: (_view, event) => this.handleEditorPaste(event),
      },
      onUpdate: ({ editor }) => {
        const html = editor.getHTML();
        if (html !== this.content) {
          this.contentChange.emit(html);
        }
        this.saveDraft(html);

        if (editor.isActive('codeBlock')) {
          const attrs = editor.getAttributes('codeBlock');
          if (attrs['langId']) {
            this.currentLangId = attrs['langId'];
          }
        }
      },
      onSelectionUpdate: ({ editor }) => {
        if (editor.isActive('codeBlock')) {
          const attrs = editor.getAttributes('codeBlock');
          if (attrs['langId']) {
            this.currentLangId = attrs['langId'];
          }
        }
      },
    });
    this.editorMounted = true;
  }

  private destroyEditor(): void {
    if (this.editor) {
      this.editor.destroy();
      this.editor = null;
    }
  }

  getCurrentContent(): string {
    if (this.editor) return this.editor.getHTML();
    return this.content ?? '';
  }

  currentHeadingLabel(): string {
    const active = this.activeHeading();
    return this.headingOptions.find((option) => option.value === active)?.label ?? 'Normal text';
  }

  activeHeading(): HeadingValue {
    if (this.isActive('heading', { level: 1 })) return 'h1';
    if (this.isActive('heading', { level: 2 })) return 'h2';
    if (this.isActive('heading', { level: 3 })) return 'h3';
    return 'paragraph';
  }

  currentAlignLabel(): string {
    const active = this.activeAlign();
    return this.alignOptions.find((option) => option.value === active)?.label ?? 'Align left';
  }

  activeAlign(): AlignValue {
    if (this.isActive('paragraph', { textAlign: 'center' })) return 'center';
    if (this.isActive('paragraph', { textAlign: 'right' })) return 'right';
    if (this.isActive('paragraph', { textAlign: 'justify' })) return 'justify';
    return 'left';
  }

  currentAlignIcon(): ToolbarIconName {
    if (this.activeAlign() === 'center') return 'alignCenter';
    if (this.activeAlign() === 'right') return 'alignRight';
    if (this.activeAlign() === 'justify') return 'alignJustify';
    return 'alignLeft';
  }

  openMenu(menu: 'heading' | 'format' | 'align' | 'insert' | 'color' | 'list' | 'actions'): void {
    this.focusEditorForToolbarAction(false);
    const shouldOpen = !this.isMenuOpen(menu);
    this.closeAllMenus();
    if (!shouldOpen) return;
    if (menu === 'heading') this.headingMenuOpen = true;
    if (menu === 'format') this.formatMenuOpen = true;
    if (menu === 'align') this.alignMenuOpen = true;
    if (menu === 'insert') this.insertMenuOpen = true;
    if (menu === 'color') this.colorMenuOpen = true;
    if (menu === 'list') this.listMenuOpen = true;
    if (menu === 'actions') this.actionsMenuOpen = true;
  }

  isMenuOpen(menu: 'heading' | 'format' | 'align' | 'insert' | 'color' | 'list' | 'actions'): boolean {
    if (menu === 'heading') return this.headingMenuOpen;
    if (menu === 'format') return this.formatMenuOpen;
    if (menu === 'align') return this.alignMenuOpen;
    if (menu === 'insert') return this.insertMenuOpen;
    if (menu === 'color') return this.colorMenuOpen;
    if (menu === 'list') return this.listMenuOpen;
    return this.actionsMenuOpen;
  }

  closeAllMenus(): void {
    this.headingMenuOpen = false;
    this.formatMenuOpen = false;
    this.alignMenuOpen = false;
    this.insertMenuOpen = false;
    this.colorMenuOpen = false;
    this.listMenuOpen = false;
    this.actionsMenuOpen = false;
  }

  preserveToolbarSelection(event: MouseEvent | PointerEvent): void {
    if (!this.editor) return;
    const { from, to } = this.editor.state.selection;
    this.toolbarSelection = to > from ? { from, to } : null;
    event.preventDefault();
    event.stopPropagation();
  }

  applyHeading(value: HeadingValue): void {
    if (!this.editor) return;
    if (value === 'paragraph') {
      this.editor.chain().focus().setParagraph().run();
    } else {
      const level = Number(value.replace('h', '')) as 1 | 2 | 3;
      this.editor.chain().focus().toggleHeading({ level }).run();
    }
    this.closeAllMenus();
  }

  runFormatAction(action: FormatAction): void {
    if (action === 'bold') this.toggleBold();
    if (action === 'italic') this.toggleItalic();
    if (action === 'underline') this.toggleUnderline();
    if (action === 'strike') this.toggleStrike();
    if (action === 'inlineCode') this.editor?.chain().focus().toggleCode().run();
    this.closeAllMenus();
  }

  runListAction(action: ListAction): void {
    if (action === 'orderedList') this.toggleOrderedList();
    if (action === 'bulletList') this.toggleBulletList();
    this.closeAllMenus();
  }

  runActionOption(action: ActionOption): void {
    if (action === 'undo') this.undo();
    if (action === 'redo') this.redo();
    if (action === 'clearDraft') this.clearDraft();
    this.closeAllMenus();
  }

  formatOptionGlyph(action: FormatAction): string {
    if (action === 'bold') return 'B';
    if (action === 'italic') return 'I';
    if (action === 'underline') return 'U';
    if (action === 'strike') return 'S';
    return '</>';
  }

  listOptionIcon(action: ListAction): ToolbarIconName {
    return action === 'orderedList' ? 'listOrdered' : 'listBullet';
  }

  actionOptionIcon(action: ActionOption): ToolbarIconName {
    if (action === 'undo') return 'undo';
    if (action === 'redo') return 'redo';
    return 'trash';
  }

  applyAlign(value: AlignValue): void {
    this.setTextAlign(value);
    this.closeAllMenus();
  }

  insertCodeBlock(langId: LangId): void {
    if (!this.editor) return;
    this.currentLangId = langId;
    const editor = this.focusEditorForToolbarAction();
    if (!editor) return;
    editor
      .chain()
      .insertContent({
        type: 'codeBlock',
        attrs: { langId },
        content: [],
      })
      .run();
    this.insertMenuOpen = false;
  }

  displayShortcut(shortcut: string): string {
    const isMac = typeof navigator !== 'undefined' && /mac/i.test((navigator.platform || navigator.userAgent || '').toLowerCase());
    if (!isMac) return shortcut.split('Mod').join('Ctrl');
    const parts = shortcut.split('+').map((part) => part.trim());
    const mapped = parts.map((part) => {
      switch (part) {
        case 'Mod':
          return '⌘';
        case 'Shift':
          return '⇧';
        case 'Alt':
          return '⌥';
        default:
          return part.toUpperCase();
      }
    });
    return mapped.join('');
  }

  buttonTitle(label: string, shortcut?: string, _emoji?: string): string {
    if (this.isMobileToolbar) {
      return label;
    }
    if (!shortcut) {
      return label;
    }
    return `${label} (${this.displayShortcut(shortcut)})`;
  }

  setContent(newContent: string): void {
    if (this.editor) {
      this.isApplyingExternalChange = true;
      this.editor.commands.setContent(newContent || '<p></p>', false);
      this.isApplyingExternalChange = false;
    } else {
      this.content = newContent;
    }
  }

  toggleBold(): void {
    this.editor?.chain().focus().toggleBold().run();
  }

  toggleItalic(): void {
    this.editor?.chain().focus().toggleItalic().run();
  }

  toggleStrike(): void {
    this.editor?.chain().focus().toggleStrike().run();
  }

  toggleUnderline(): void {
    this.editor?.chain().focus().toggleUnderline().run();
  }

  toggleHeading(level: 1 | 2 | 3): void {
    this.editor?.chain().focus().toggleHeading({ level }).run();
  }

  toggleBulletList(): void {
    this.editor?.chain().focus().toggleBulletList().run();
  }

  toggleOrderedList(): void {
    this.editor?.chain().focus().toggleOrderedList().run();
  }

  toggleTaskList(): void {
    this.editor?.chain().focus().toggleTaskList().run();
  }

  toggleBlockquote(): void {
    this.editor?.chain().focus().toggleBlockquote().run();
  }

  setHorizontalRule(): void {
    this.editor?.chain().focus().setHorizontalRule().run();
  }

  toggleCodeBlock(): void {
    if (!this.editor) {
      return;
    }

    const { empty } = this.editor.state.selection;
    if (this.editor.isActive('codeBlock')) {
      this.editor.chain().focus().setParagraph().run();
      return;
    }

    if (!empty) {
      (this.editor.chain().focus().toggleCodeBlock as any)({ langId: this.currentLangId }).run();
    } else {
      this.editor
        .chain()
        .focus()
        .command(({ commands }) => commands.setCodeBlock({ langId: this.currentLangId } as any))
        .run();
    }
  }

  setCodeBlockLanguage(langId: LangId): void {
    this.currentLangId = langId;

    if (this.editor?.isActive('codeBlock')) {
      this.editor
        .chain()
        .focus()
        .updateAttributes('codeBlock', { langId })
        .run();
    }
  }

  setTextAlign(align: 'left' | 'center' | 'right' | 'justify'): void {
    this.focusEditorForToolbarAction()?.chain().setTextAlign(align).run();
  }

  hasActiveColors(): boolean {
    return !!this.activeTextColor() || !!this.activeHighlightColor();
  }

  activeTextColor(): string | null {
    const color = this.editor?.getAttributes('textStyle')['color'];
    return typeof color === 'string' && color.length > 0 ? color : null;
  }

  activeHighlightColor(): string | null {
    const color = this.editor?.getAttributes('highlight')['color'];
    return typeof color === 'string' && color.length > 0 ? color : null;
  }

  setTextColor(color: string): void {
    this.focusEditorForToolbarAction()?.chain().setColor(color).run();
    this.colorMenuOpen = false;
  }

  clearTextColor(): void {
    this.focusEditorForToolbarAction()?.chain().unsetColor().run();
    this.colorMenuOpen = false;
  }

  setHighlight(color: string): void {
    this.focusEditorForToolbarAction()?.chain().setHighlight({ color }).run();
    this.colorMenuOpen = false;
  }

  clearHighlight(): void {
    this.focusEditorForToolbarAction()?.chain().unsetHighlight().run();
    this.colorMenuOpen = false;
  }

  isHighlightActive(color: string): boolean {
    return this.isActive('highlight', { color });
  }

  private focusEditorForToolbarAction(fallbackToFocus = true): Editor | null {
    if (!this.editor) return null;
    const current = this.editor.state.selection;
    const hasCurrentRange = current.to > current.from;
    const nextSelection = hasCurrentRange ? { from: current.from, to: current.to } : this.toolbarSelection;
    if (!nextSelection) {
      if (fallbackToFocus) this.editor.commands.focus();
      return this.editor;
    }
    try {
      this.editor.chain().focus().setTextSelection(nextSelection).run();
    } catch {
      this.editor.commands.focus();
    }
    return this.editor;
  }

  undo(): void {
    this.editor?.chain().focus().undo().run();
  }

  redo(): void {
    this.editor?.chain().focus().redo().run();
  }

  isActive(name: string, attrs: Record<string, any> = {}): boolean {
    return this.editor?.isActive(name, attrs) || false;
  }

  isCodeBlockLanguage(langId: LangId): boolean {
    return this.isActive('codeBlock', { langId });
  }

  clearDraft(): void {
    const key = this.getStorageKey();
    if (!key) return;
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore storage failures
    }
  }

  private resolveInitialContent(): string {
    const persisted = this.content || '<p></p>';
    const draft = this.readDraft();
    if (!draft || !this.editorMode) {
      return persisted;
    }
    if (normalizedCompare(draft, persisted)) {
      return persisted;
    }
    this.contentChange.emit(draft);
    return draft;
  }

  private readDraft(): string | null {
    const key = this.getStorageKey();
    if (!key) return null;
    try {
      const value = window.localStorage.getItem(key);
      return value && value.trim().length > 0 ? value : null;
    } catch {
      return null;
    }
  }

  private saveDraft(html: string): void {
    const key = this.getStorageKey();
    if (!key || !this.editorMode) return;
    try {
      if (normalizedCompare(html, this.content || '<p></p>')) {
        window.localStorage.removeItem(key);
        return;
      }
      window.localStorage.setItem(key, html);
    } catch {
      // ignore storage failures
    }
  }

  private getStorageKey(): string | null {
    const key = this.draftKey?.trim();
    if (!key) return null;
    return `${ContentComponent.DRAFT_PREFIX}${key}`;
  }

  private handleEditorKeyDown(event: KeyboardEvent): boolean {
    if (this.tryHandleBracketAutopair(event)) return true;
    if (this.tryHandleToolbarShortcuts(event)) return true;
    if (this.tryHandleSlashCommands(event)) return true;
    return false;
  }

  private tryHandleToolbarShortcuts(event: KeyboardEvent): boolean {
    if (!this.editor) return false;
    const mod = event.ctrlKey || event.metaKey;
    if (!mod) return false;
    const key = event.key.toLowerCase();

    if (event.altKey && !event.shiftKey) {
      if (key === '0') return this.execShortcut(event, () => this.applyHeading('paragraph'));
      if (key === '1') return this.execShortcut(event, () => this.applyHeading('h1'));
      if (key === '2') return this.execShortcut(event, () => this.applyHeading('h2'));
      if (key === '3') return this.execShortcut(event, () => this.applyHeading('h3'));
      if (key === 'l') return this.execShortcut(event, () => this.applyAlign('left'));
      if (key === 'c') return this.execShortcut(event, () => this.applyAlign('center'));
      if (key === 'r') return this.execShortcut(event, () => this.applyAlign('right'));
      if (key === 'j') return this.execShortcut(event, () => this.applyAlign('justify'));
      if (key === 'k') return this.execShortcut(event, () => this.toggleCodeBlock());
    }

    if (event.shiftKey && key === 'x') return this.execShortcut(event, () => this.toggleStrike());
    if (!event.shiftKey && !event.altKey && key === 'e') return this.execShortcut(event, () => this.editor?.chain().focus().toggleCode().run());
    return false;
  }

  private updateMobileToolbarState(): void {
    if (typeof window === 'undefined') {
      this.isMobileToolbar = false;
      return;
    }
    this.isMobileToolbar = window.matchMedia('(max-width: 768px)').matches;
  }

  private execShortcut(event: KeyboardEvent, action: () => void): boolean {
    event.preventDefault();
    action();
    this.closeAllMenus();
    return true;
  }

  private tryHandleBracketAutopair(event: KeyboardEvent): boolean {
    if (!this.editor || event.ctrlKey || event.metaKey || event.altKey) {
      return false;
    }
    const pairMap: Record<string, string> = {
      '(': ')',
      '[': ']',
      '{': '}',
    };
    const closing = pairMap[event.key];
    if (!closing) return false;
    const { selection } = this.editor.state;
    if (!selection.empty || selection.$from.parent.type.name !== 'codeBlock') return false;

    event.preventDefault();
    const from = selection.from;
    const transaction = this.editor.state.tr.insertText(`${event.key}${closing}`, from, from);
    transaction.setSelection(TextSelection.create(transaction.doc, from + 1));
    this.editor.view.dispatch(transaction);
    return true;
  }

  private tryHandleSlashCommands(event: KeyboardEvent): boolean {
    if (!this.editor) return false;
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) {
      return false;
    }
    const { selection } = this.editor.state;
    if (!selection.empty || selection.$from.parent.type.name !== 'paragraph') return false;

    const commandText = selection.$from.parent.textContent.trim();
    if (commandText === '/todo') {
      event.preventDefault();
      const from = selection.$from.start();
      const to = selection.$from.end();
      this.editor.chain().focus().setTextSelection({ from, to }).deleteSelection().toggleTaskList().run();
      return true;
    }

    if (commandText === '/hr' || commandText === '/rule') {
      event.preventDefault();
      const from = selection.$from.start();
      const to = selection.$from.end();
      this.editor.chain().focus().setTextSelection({ from, to }).deleteSelection().setHorizontalRule().run();
      return true;
    }

    const codeMatch = commandText.match(/^\/code(?:\s+([a-zA-Z0-9_+-]+))?$/);
    if (!codeMatch) return false;

    const languageToken = (codeMatch[1] || 'html').toLowerCase();
    const langId = this.resolveLangId(languageToken);
    event.preventDefault();
    const from = selection.$from.start();
    const to = selection.$from.end();
    this.editor
      .chain()
      .focus()
      .setTextSelection({ from, to })
      .deleteSelection()
      .command(({ commands }) => commands.setCodeBlock({ langId } as any))
      .run();
    const nextSelection = this.editor.state.selection;
    if (nextSelection.empty) {
      const transaction = this.editor.state.tr.setSelection(TextSelection.near(this.editor.state.selection.$from));
      this.editor.view.dispatch(transaction);
    }
    return true;
  }

  private resolveLangId(token: string): LangId {
    const normalized = token.trim().toLowerCase();
    if (!normalized) return LangId.HTML;
    const variants = normalized.split(/[\/|,]/).map(part => part.trim()).filter(Boolean);
    for (const variant of variants) {
      const langId = ContentComponent.CODE_LANGUAGE_ALIASES[variant];
      if (langId !== undefined) {
        return langId;
      }
    }
    return LangId.HTML;
  }

  private handleEditorPaste(event: ClipboardEvent): boolean {
    if (!this.editor) return false;
    const selection = this.editor.state.selection;
    const inCode = selection.$from.parent.type.name === 'codeBlock' || this.editor.isActive('code');
    if (inCode) {
      return false;
    }

    const plainText = event.clipboardData?.getData('text/plain') ?? '';
    if (!plainText || !plainText.includes('\n')) {
      return false;
    }

    event.preventDefault();
    const content = this.textToStructuredContent(plainText);
    this.editor.chain().focus().insertContent(content).run();
    return true;
  }

  private textToStructuredContent(text: string): JSONContent[] {
    const normalized = text.replace(/\r\n/g, '\n');
    const paragraphs = normalized.split(/\n{2,}/).map((chunk) => chunk.trimEnd()).filter(Boolean);
    if (!paragraphs.length) {
      return [{ type: 'paragraph' }];
    }

    return paragraphs.map((paragraph) => {
      const lines = paragraph.split('\n');
      const content: JSONContent[] = [];
      lines.forEach((line, index) => {
        if (line.length > 0) {
          content.push({ type: 'text', text: line });
        }
        if (index < lines.length - 1) {
          content.push({ type: 'hardBreak' });
        }
      });
      return { type: 'paragraph', content };
    });
  }
}

function normalizedCompare(a: string, b: string): boolean {
  return normalizeHtml(a) === normalizeHtml(b);
}

function normalizeHtml(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}
