import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSnackBar } from '@angular/material/snack-bar';
import { SubLevelEditorData, SubLevelLangData } from '../../course-editor.component';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Placeholder from '@tiptap/extension-placeholder';
import { createSafeLowlight } from 'src/app/utils/lowlight.utils';
import { presentSnackBar } from 'src/global';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';

interface CodingLanguageOption {
  id: number;
  label: string;
  description: string;
}

@Component({
  selector: 'sublevel-content-step',
  templateUrl: './sublevel-content-step.component.html',
  styleUrls: ['./sublevel-content-step.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule]
})
export class SubLevelContentStepComponent implements OnInit, OnDestroy {
  @Input() subLevel!: SubLevelEditorData;
  @Input() selectedLanguages: number[] = [1];
  @Output() complete = new EventEmitter<SubLevelEditorData>();
  @Output() cancel = new EventEmitter<void>();
  @Output() contentChange = new EventEmitter<SubLevelEditorData>();

  @ViewChild('contentEditorElement') contentEditorElement?: ElementRef;

  currentLangTab: number = 1;
  contentEditor: Editor | null = null;
  currentLanguage: string = 'javascript';
  includeTask: boolean = false;

  allLanguages = [
    { id: 1, name: 'English', flag: '🇬🇧' },
    { id: 2, name: 'French', flag: '🇫🇷' }
  ];

  codingLanguageOptions: CodingLanguageOption[] = [
    { id: 1, label: 'HTML', description: 'Structure and markup' },
    { id: 2, label: 'CSS', description: 'Styling and layout' },
    { id: 3, label: 'JavaScript', description: 'Interactivity and logic' }
  ];

  get languages() {
    return this.allLanguages.filter(lang => this.selectedLanguages.includes(lang.id));
  }

  get selectedCodingLanguages(): number[] {
    return this.subLevel.codingLangIds ?? [];
  }

  availableLanguages = [
    { value: 'javascript', label: 'JavaScript' },
    { value: 'typescript', label: 'TypeScript' },
    { value: 'python', label: 'Python' },
    { value: 'html', label: 'HTML' },
    { value: 'css', label: 'CSS' },
    { value: 'json', label: 'JSON' }
  ];

  constructor(private snackBar: MatSnackBar) {}

  ngOnInit(): void {
    if (this.selectedLanguages.length > 0) {
      this.currentLangTab = this.selectedLanguages[0];
    }

    this.subLevel.codingLangIds = this.subLevel.codingLangIds ?? [];
    this.includeTask = this.subLevel.hasCodeEditor || this.subLevel.codingLangIds.length > 0;

    setTimeout(() => this.initEditor(), 100);
  }

  ngOnDestroy(): void {
    this.destroyEditor();
  }

  initEditor(): void {
    if (!this.contentEditorElement || this.contentEditor) return;

    const lowlight = createSafeLowlight();

    const currentLangData = this.getCurrentLangData();

    this.contentEditor = new Editor({
      element: this.contentEditorElement.nativeElement,
      extensions: [
        StarterKit.configure({
          codeBlock: false,
        }),
        CodeBlockLowlight.configure({
          lowlight,
          defaultLanguage: 'javascript',
        }),
        Placeholder.configure({
          placeholder: 'Start typing the lesson content...',
        }),
      ],
      content: currentLangData?.content || '<p></p>',
      editorProps: {
        attributes: {
          class: 'tiptap-editor',
        },
      },
      onUpdate: ({ editor }) => {
        const currentLang = this.getCurrentLangData();
        if (currentLang) {
          currentLang.content = editor.getHTML();
          // Эмитим изменения контента
          this.emitContentChange();
        }
        
        // Update current language if cursor in code block
        if (editor.isActive('codeBlock')) {
          const attrs = editor.getAttributes('codeBlock');
          if (attrs['language']) {
            this.currentLanguage = attrs['language'];
          }
        }
      },
      onSelectionUpdate: ({ editor }) => {
        if (editor.isActive('codeBlock')) {
          const attrs = editor.getAttributes('codeBlock');
          if (attrs['language']) {
            this.currentLanguage = attrs['language'];
          }
        }
      },
      autofocus: 'end',
    });
  }

  destroyEditor(): void {
    if (this.contentEditor) {
      this.contentEditor.destroy();
      this.contentEditor = null;
    }
  }

  switchLanguageTab(langId: number): void {
    // Сохраняем текущий контент
    if (this.contentEditor) {
      const currentLang = this.getCurrentLangData();
      if (currentLang) {
        currentLang.content = this.contentEditor.getHTML();
      }
    }

    // Переключаем язык
    this.currentLangTab = langId;

    // Загружаем контент нового языка
    if (this.contentEditor) {
      const newLangData = this.getCurrentLangData();
      this.contentEditor.commands.setContent(newLangData?.content || '<p></p>');
    }
  }

  getCurrentLangData(): SubLevelLangData | undefined {
    return this.subLevel.subLevelLangs.find(lang => lang.langId === this.currentLangTab);
  }

  getLanguageName(langId: number): string {
    return this.languages.find(l => l.id === langId)?.name || 'Unknown';
  }

  getLanguageFlag(langId: number): string {
    return this.languages.find(l => l.id === langId)?.flag || '';
  }

  // Toolbar actions
  toggleBold() {
    this.contentEditor?.chain().focus().toggleBold().run();
  }

  toggleItalic() {
    this.contentEditor?.chain().focus().toggleItalic().run();
  }

  toggleStrike() {
    this.contentEditor?.chain().focus().toggleStrike().run();
  }

  toggleCode() {
    this.contentEditor?.chain().focus().toggleCode().run();
  }

  toggleCodeBlock() {
    if (!this.contentEditor) return;

    // Если уже в code block - выключаем его
    if (this.contentEditor.isActive('codeBlock')) {
      this.contentEditor.chain().focus().setParagraph().run();
      return;
    }

    const { empty } = this.contentEditor.state.selection;

    // Если есть выделенный текст - превращаем его в code block
    if (!empty) {
      this.contentEditor.chain().focus().toggleCodeBlock({ language: this.currentLanguage }).run();
    } else {
      // При пустом выделении превращаем текущий блок в code block,
      // чтобы курсор сразу оказался внутри блока, а не в строке ниже.
      this.contentEditor
        .chain()
        .focus()
        .setCodeBlock({ language: this.currentLanguage })
        .run();
    }
  }

  setCodeBlockLanguage(language: string) {
    this.currentLanguage = language;
    if (language === 'html') {
      console.info('[SubLevelContentStepComponent] Switched code block language to HTML', {
        subLevelId: this.subLevel?.id,
        hasEditor: !!this.contentEditor,
      });
    }
    if (this.isActive('codeBlock')) {
      this.contentEditor?.chain().focus().updateAttributes('codeBlock', { language }).run();
    }
  }

  toggleHeading(level: 1 | 2 | 3) {
    this.contentEditor?.chain().focus().toggleHeading({ level }).run();
  }

  toggleBulletList() {
    this.contentEditor?.chain().focus().toggleBulletList().run();
  }

  toggleOrderedList() {
    this.contentEditor?.chain().focus().toggleOrderedList().run();
  }

  toggleBlockquote() {
    this.contentEditor?.chain().focus().toggleBlockquote().run();
  }

  setHorizontalRule() {
    this.contentEditor?.chain().focus().setHorizontalRule().run();
  }

  undo() {
    this.contentEditor?.chain().focus().undo().run();
  }

  redo() {
    this.contentEditor?.chain().focus().redo().run();
  }

  isActive(name: string, attrs = {}): boolean {
    return this.contentEditor?.isActive(name, attrs) || false;
  }

  onNext(): void {
    // Сохраняем контент текущего языка
    if (this.contentEditor) {
      const currentLang = this.getCurrentLangData();
      if (currentLang) {
        currentLang.content = this.contentEditor.getHTML();
      }
    }

    if (!this.includeTask) {
      this.subLevel.hasCodeEditor = false;
      this.subLevel.codingLangIds = [];
    }

    this.complete.emit(this.subLevel);
  }

  onCancel(): void {
    this.cancel.emit();
  }

  onSkipCodeEditor(): void {
    this.includeTask = false;
    this.subLevel.hasCodeEditor = false;
    this.subLevel.codingLangIds = [];
    this.onNext();
  }

  onGoToCodeEditor(): void {
    // Сохраняем контент текущего языка перед любыми проверками
    if (this.contentEditor) {
      const currentLang = this.getCurrentLangData();
      if (currentLang) {
        currentLang.content = this.contentEditor.getHTML();
      }
    }

    // Проверяем валидность формы
    if (!this.isValid()) {
      this.showInfoDialog('Validation', 'Please fill in the content and select at least one programming language for the coding task.');
      return;
    }

    // Если задача не включена, сохраняем без редактора кода
    if (!this.includeTask) {
      this.onSkipCodeEditor();
      return;
    }

    // Проверяем, что выбраны языки программирования
    if (!this.subLevel.codingLangIds || this.subLevel.codingLangIds.length === 0) {
      this.showInfoDialog('Validation', 'Select at least one programming language for the coding task.');
      return;
    }

    // Устанавливаем флаги для перехода к редактору кода
    this.subLevel.hasCodeEditor = true;
    this.includeTask = true;

    // Эмитим событие для перехода на следующий шаг
    this.complete.emit(this.subLevel);
  }

  toggleIncludeTask(value: boolean): void {
    this.includeTask = value;
    this.subLevel.hasCodeEditor = value;

    if (!value) {
      this.subLevel.codingLangIds = [];
    } else if (!this.subLevel.codingLangIds.length) {
      this.subLevel.codingLangIds = [this.codingLanguageOptions[0].id];
    }

    // Эмитим изменения для обновления workingData
    this.emitContentChange();
  }

  isCodingLanguageSelected(id: number): boolean {
    return this.subLevel.codingLangIds.includes(id);
  }

  toggleCodingLanguage(id: number): void {
    const set = new Set(this.subLevel.codingLangIds);
    if (set.has(id)) {
      set.delete(id);
    } else {
      set.add(id);
    }
    this.subLevel.codingLangIds = Array.from(set);
    
    // Эмитим изменения для обновления workingData
    this.emitContentChange();
  }

  private emitContentChange(): void {
    // Сохраняем контент текущего языка перед эмитом
    if (this.contentEditor) {
      const currentLang = this.getCurrentLangData();
      if (currentLang) {
        currentLang.content = this.contentEditor.getHTML();
      }
    }

    // Обновляем флаг hasCodeEditor
    this.subLevel.hasCodeEditor = this.includeTask && this.subLevel.codingLangIds.length > 0;

    // Эмитим обновленные данные
    this.contentChange.emit(this.subLevel);
  }

  getSelectedCodingLanguageLabels(): string {
    if (!this.subLevel.codingLangIds.length) {
      return 'No languages selected';
    }

    return this.subLevel.codingLangIds
      .map(id => this.codingLanguageOptions.find(opt => opt.id === id)?.label || 'Unknown')
      .join(', ');
  }

  isValid(): boolean {
    const hasContent = this.subLevel.subLevelLangs.some(lang =>
      lang.content && lang.content !== '<p></p>' && lang.content.trim()
    );

    if (!this.includeTask) {
      return hasContent;
    }

    return hasContent && this.subLevel.codingLangIds.length > 0;
  }

  private showInfoDialog(title: string, message: string): void {
    presentSnackBar(`${title}: ${message}`, SnackBarColor.WARNING, this.snackBar, undefined, 3200);
  }
}

