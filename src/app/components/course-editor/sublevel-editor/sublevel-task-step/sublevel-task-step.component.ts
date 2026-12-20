import { Component, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SubLevelEditorData, SubLevelLangData, SubLevelTaskDraft, TaskValidationRules, createDefaultTaskValidationRules } from '../../course-editor.component';

type TaskValidationKey = keyof TaskValidationRules;
type TaskValidationState = TaskValidationRules;

interface TaskValidationOption {
  key: TaskValidationKey;
  label: string;
  description: string;
}

@Component({
  selector: 'sublevel-task-step',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './sublevel-task-step.component.html',
  styleUrls: ['./sublevel-task-step.component.scss']
})
export class SubLevelTaskStepComponent implements OnInit, OnChanges {
  @Input() subLevel!: SubLevelEditorData;
  @Input() selectedLanguages: number[] = [1];
  @Input() activeLanguageId: number | null = null;
  @Output() taskChange = new EventEmitter<SubLevelEditorData>();

  currentLangTab = 1;
  instructionsValue = '';
  readonly maxInstructionLength = 300;

  readonly validationOptions: TaskValidationOption[] = [
    {
      key: 'strictMode',
      label: 'Strict mode',
      description: 'Compare the learner solution exactly to the reference result.'
    },
    {
      key: 'caseSensitive',
      label: 'Case sensitive',
      description: 'Treat upper and lower case characters as different symbols.'
    },
    {
      key: 'ignoreWhitespace',
      label: 'Ignore whitespace',
      description: 'Skip extra spaces, tabs or blank lines during comparison.'
    },
    {
      key: 'ignoreComments',
      label: 'Ignore comments',
      description: 'Drop HTML, CSS or JS comments before running the comparison.'
    },
    {
      key: 'allowPunctuationVariance',
      label: 'Allow minor punctuation differences',
      description: 'Permit small punctuation changes (commas, quotes) without failing.'
    },
    {
      key: 'validateHtmlStructure',
      label: 'Strict HTML structure',
      description: 'Require <!DOCTYPE>, <html>, <head>, and <body> tags to be present and correct.'
    },
    {
      key: 'enableIntentValidation',
      label: 'Enable intent validation',
      description: 'Use advanced semantic analysis to check the intention of the code (experimental).'
    },
    {
      key: 'enableStyleValidation',
      label: 'Enable style validation',
      description: 'Check if the required CSS styles are applied to the elements.'
    }
  ];

  private validationState: TaskValidationState = createDefaultTaskValidationRules();

  ngOnInit(): void {
    this.initialize();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['subLevel'] || changes['selectedLanguages']) {
      this.initialize();
    }
    if (this.shouldUseExternalLanguage() && changes['activeLanguageId'] && !changes['activeLanguageId'].firstChange) {
      this.setCurrentLanguage(this.activeLanguageId, true);
    }
  }

  get codingLanguages(): number[] {
    return this.subLevel.codingLangIds ?? [];
  }

  onInstructionsChange(value: string): void {
    this.instructionsValue = value;
    this.persistInstructions();
  }

  private initialize(): void {
    this.ensureCollections();
    this.ensureLanguageEntries();
    this.ensureTaskDrafts();
    this.currentLangTab = this.determineInitialLanguage();
    this.instructionsValue = this.getCurrentLangData()?.task ?? '';
    this.validationState = this.deriveValidationState();
    this.syncValidationTargets(false);
  }

  private persistInstructions(): void {
    const current = this.getOrCreateLangData(this.currentLangTab);
    current.task = this.instructionsValue;
    this.emitTaskChange();
  }

  // Публичный метод для принудительного сохранения изменений перед сохранением
  ensureChangesSaved(): void {
    this.persistInstructions();
  }

  private getOrCreateTaskDraft(codingLangId: number): SubLevelTaskDraft {
    if (!Array.isArray(this.subLevel.codeEditorData)) {
      this.subLevel.codeEditorData = [];
    }
    let draft = this.subLevel.codeEditorData.find(
      (task: SubLevelTaskDraft) => task.codingLangId === codingLangId
    );
    if (!draft) {
      draft = {
        codingLangId,
        langId: 1,
        correctStrokes: [],
        userStrokes: [],
        availableBlocks: [],
        validationRules: createDefaultTaskValidationRules(),
        userStrokesLocked: true
      };
      this.subLevel.codeEditorData.push(draft);
    }
    return draft;
  }

  private emitTaskChange(): void {
    this.taskChange.emit(this.subLevel);
  }

  get instructionsCharCount(): number {
    return this.instructionsValue?.length ?? 0;
  }

  private ensureCollections(): void {
    if (!this.subLevel.subLevelLangs) {
      this.subLevel.subLevelLangs = [];
    }
    if (!Array.isArray(this.subLevel.codeEditorData)) {
      this.subLevel.codeEditorData = [];
    }
    if (!this.subLevel.codingLangIds) {
      this.subLevel.codingLangIds = [];
    }
  }

  private ensureLanguageEntries(): void {
    const knownLangs = new Set(this.subLevel.subLevelLangs.map(lang => lang.langId));
    this.selectedLanguages.forEach(langId => {
      if (!knownLangs.has(langId)) {
        this.subLevel.subLevelLangs.push({
          langId,
          title: '',
          content: '',
          task: ''
        });
      }
    });
  }

  private ensureTaskDrafts(): void {
    this.codingLanguages.forEach(langId => this.getOrCreateTaskDraft(langId));
  }

  private determineInitialLanguage(): number {
    if (this.shouldUseExternalLanguage() && this.activeLanguageId) {
      return this.activeLanguageId;
    }
    if (this.selectedLanguages.includes(this.currentLangTab)) {
      return this.currentLangTab;
    }
    return this.selectedLanguages[0] ?? 1;
  }

  private setCurrentLanguage(langId: number | null, persistPrevious: boolean = true): void {
    if (!langId) {
      return;
    }
    if (langId === this.currentLangTab) {
      return;
    }
    if (persistPrevious) {
      this.persistInstructions();
    }
    this.currentLangTab = langId;
    this.instructionsValue = this.getCurrentLangData()?.task ?? '';
  }

  private getCurrentLangData(): SubLevelLangData | undefined {
    return this.subLevel.subLevelLangs.find(lang => lang.langId === this.currentLangTab);
  }

  private getOrCreateLangData(langId: number): SubLevelLangData {
    let lang = this.subLevel.subLevelLangs.find(item => item.langId === langId);
    if (!lang) {
      lang = { langId, title: '', content: '', task: '' };
      this.subLevel.subLevelLangs.push(lang);
    }
    return lang;
  }

  private shouldUseExternalLanguage(): boolean {
    return (this.activeLanguageId ?? null) !== null;
  }

  private deriveValidationState(): TaskValidationState {
    if (this.subLevel.taskValidationRules) {
      return {
        ...createDefaultTaskValidationRules(),
        ...this.subLevel.taskValidationRules
      };
    }
    const firstTaskRules = this.subLevel.codeEditorData?.[0]?.validationRules;
    if (firstTaskRules) {
      return {
        ...createDefaultTaskValidationRules(),
        ...firstTaskRules
      };
    }
    return createDefaultTaskValidationRules();
  }

  getValidationValue(key: TaskValidationKey): boolean {
    return this.validationState[key];
  }

  toggleValidationRule(key: TaskValidationKey, checked: boolean): void {
    this.validationState = {
      ...this.validationState,
      [key]: checked
    };
    this.syncValidationTargets();
  }

  onValidationToggle(key: TaskValidationKey, event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (!target) {
      return;
    }
    this.toggleValidationRule(key, target.checked);
  }

  private syncValidationTargets(emitChange: boolean = true): void {
    this.subLevel.taskValidationRules = { ...this.validationState };
    if (!Array.isArray(this.subLevel.codeEditorData)) {
      this.subLevel.codeEditorData = [];
    }
    this.subLevel.codeEditorData.forEach((task: SubLevelTaskDraft) => {
      task.validationRules = { ...this.validationState };
    });
    if (emitChange) {
      this.emitTaskChange();
    }
  }
}


