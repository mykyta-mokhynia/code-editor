import { Component, OnInit, OnDestroy, Inject, ChangeDetectionStrategy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, animationFrameScheduler } from 'rxjs';
import { auditTime } from 'rxjs/operators';
import { MatDialogRef, MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';

import { NodeEditService, EditDraft } from '../../services/code-editor-services/node-edit.service';
import { LangId } from '../../types/enums/coding-languages.enum';
import { HighlightCacheService } from '../../services/code-editor-services/highlight-cache.service';
import { AllLangAvailableData, HtmlAvailableData } from 'node/src/models/business/coding_languages';

/**
 * EditComponent - Fast, efficient editor using new Stroke system
 * Works directly with EditDraft from NodeEditService
 * No legacy conversions, pure new system
 */
@Component({
  selector: 'edit',
  templateUrl: './edit.component.html',
  styleUrls: ['./edit.component.scss'],
  imports: [CommonModule, FormsModule, MatDialogModule],
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EditComponent implements OnInit, OnDestroy {
  draft: EditDraft | null = null;
  errors: string[] | null = null;

  private draftSub?: Subscription;
  private errorsSub?: Subscription;

  // Local working copy for reactive editing (HTML)
  tagName: string = '';
  attributes: Record<string, string | boolean> = {};
  textContent: string = '';
  textContentLines: string[] = [];

  // Local working copy for reactive editing (CSS)
  selector: string = '';
  declarations: Array<{ property: string; value: string; important?: boolean }> = [];

  // Attribute editing
  newAttrKey: string = '';
  newAttrValue: string = '';

  // CSS declaration editing
  newDeclProperty: string = '';
  newDeclValue: string = '';
  newDeclImportant: boolean = false;

  // Available data from backend
  codeAvailableData: AllLangAvailableData[] = [];

  // Common attributes for quick add (will be filtered by allowedProperties)
  showCommonAttrs = false;

  highlightedPreview = '';

  constructor(
    private dialogRef: MatDialogRef<EditComponent>,
    @Inject(MAT_DIALOG_DATA) private data: {
      nodeEditService: NodeEditService;
      codeAvailableData?: AllLangAvailableData[];
      codingLangId?: LangId;
      anchorStrokeId?: number;
    },
    private highlightCache: HighlightCacheService,
    private cdr: ChangeDetectorRef
  ) {
    this.nodeEdit = data.nodeEditService;
    // Get available data for filtering attributes
    this.codeAvailableData = data.codeAvailableData || [];
    // Get language ID
    this.codingLangId = data.codingLangId || LangId.HTML;
    this.anchorStrokeId = data.anchorStrokeId ?? null;
  }

  // Language type
  codingLangId: LangId = LangId.HTML;

  // Helper to check if current language is CSS
  get isCss(): boolean {
    // Детектируем режим по наличию полей CSS в черновике
    if (this.draft) {
      return this.draft.selector !== undefined || this.draft.declarations !== undefined;
    }
    return this.codingLangId === LangId.CSS;
  }

  private nodeEdit: NodeEditService;
  private anchorStrokeId: number | null;
  private draftRequested = false;
  private isClosing = false;
  private draftUpdate$ = new Subject<void>();
  private draftUpdateSub?: Subscription;
  private pendingDraftUpdate = false;
  private previewCode = '';
  private previewLanguage: 'html' | 'css' = 'html';

  ngOnInit() {
    this.isClosing = false;
    // Сначала очищаем локальное состояние
    this.resetLocalState();

    // Гарантируем что работаем с anchor stroke (OPEN/SELF)
    if (this.anchorStrokeId != null) {
      const resolvedAnchor = this.nodeEdit.getAnchorIdForStroke(this.anchorStrokeId);
      this.anchorStrokeId = resolvedAnchor;
      // Инициируем draft сразу — даже если диалог открыт повторно
      this.nodeEdit.open(resolvedAnchor);
    }

    this.draftSub = this.nodeEdit.draft$.subscribe(draft => {
      if (!draft) {
        this.draft = null;
        this.resetLocalState();
        this.refreshPreview();
        if (!this.isClosing) {
          this.ensureDraftRequested(true);
        }
        this.cdr.markForCheck();
        return;
      }

      // Draft получен — разрешаем повторный запрос при необходимости
      this.draftRequested = false;

      const draftChanged = this.draft?.anchorId !== draft.anchorId;
      this.draft = draft;
      this.loadDraft(draft, draftChanged);
      this.refreshPreview();
      this.cdr.markForCheck();
    });

    if (!this.nodeEdit.draft$.value) {
      this.ensureDraftRequested();
    }

    // Subscribe to validation errors
    this.errorsSub = this.nodeEdit.errors$.subscribe(errors => {
      this.errors = errors;
      this.cdr.markForCheck();
    });

    this.draftUpdateSub = this.draftUpdate$
      .pipe(auditTime(16, animationFrameScheduler))
      .subscribe(() => this.flushDraftUpdate());
  }

  private resetLocalState(): void {
    // HTML mode
    this.tagName = '';
    this.attributes = {};
    this.textContent = '';
    this.textContentLines = [];

    // CSS mode
    this.selector = '';
    this.declarations = [];

    // Editing fields
    this.newAttrKey = '';
    this.newAttrValue = '';
    this.newDeclProperty = '';
    this.newDeclValue = '';
    this.newDeclImportant = false;

    this.errors = null;
    this.previewCode = '';
    this.previewLanguage = this.isCss ? 'css' : 'html';
    this.highlightedPreview = '';
  }

  private ensureDraftRequested(force = false): void {
    if (!force && this.draftRequested) return;
    if (this.anchorStrokeId == null) return;
    this.draftRequested = true;
    setTimeout(() => {
      this.nodeEdit.open(this.anchorStrokeId!);
    }, 0);
  }

  ngOnDestroy() {
    this.draftSub?.unsubscribe();
    this.errorsSub?.unsubscribe();
    this.draftUpdateSub?.unsubscribe();
    this.draftUpdate$.complete();
    // Очищаем состояние при уничтожении компонента
    this.resetLocalState();
    this.draft = null;
  }

  private loadDraft(draft: EditDraft, force = false): void {
    try {
      if (this.isCss) {
        // CSS mode
        const nextSelector = draft.selector || '';
        if (force || this.selector !== nextSelector) {
          this.selector = nextSelector;
        }
        this.declarations = draft.declarations ? draft.declarations.map(decl => ({ ...decl })) : [];
      } else {
        // HTML mode
        const nextTag = draft.tagName || 'div';
        if (force || this.tagName !== nextTag) {
          this.tagName = nextTag;
        }
        this.attributes = { ...(draft.attributes || {}) };
        // Конвертируем <br> обратно в переносы строк для textarea
        const nextTextContent = this.convertBrToNewlines(draft.textContent || '');
        if (force || this.textContent !== nextTextContent) {
          this.textContent = nextTextContent;
          this.textContentLines = this.computeTextContentLines(this.textContent);
        }
      }
    } catch (error) {
      console.error('❌ Error loading draft:', error, draft);
      this.errors = ['Failed to load draft data'];
      this.cdr.markForCheck();
    }
  }

  // Конвертирует <br> и <br/> в переносы строк для редактирования в textarea
  private convertBrToNewlines(text: string): string {
    return text.replace(/<br\s*\/?>/gi, '\n');
  }

  // Конвертирует переносы строк (\n) в <br> для сохранения в stroke.text
  private convertNewlinesToBr(text: string): string {
    return text.replace(/\r?\n/g, '<br>');
  }


  // Text content changes
  onTextContentChange(value: string): void {
    this.textContent = value;
    this.textContentLines = this.computeTextContentLines(value);
    this.updateDraft();
  }

  // Handle Enter key to add indentation
  onTextareaKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      const textarea = event.target as HTMLTextAreaElement;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const text = textarea.value;

      // Получаем текущую строку и её отступ
      const lines = text.substring(0, start).split('\n');
      const currentLine = lines[lines.length - 1];
      const indentMatch = currentLine.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1] : '';

      // Вставляем новую строку с отступом
      const newText = text.substring(0, start) + '\n' + indent + text.substring(end);
      this.textContent = newText;
      this.textContentLines = this.computeTextContentLines(newText);

      // Устанавливаем курсор после отступа
      setTimeout(() => {
        const newPos = start + 1 + indent.length;
        textarea.setSelectionRange(newPos, newPos);
      }, 0);

      event.preventDefault();
      this.updateDraft();
    }
  }

  // Attribute management
  onAttrValueChange(key: string, value: string | boolean): void {
    if (value === '' || value === false) {
      delete this.attributes[key];
    } else {
      this.attributes[key] = value;
    }
    this.updateDraft();
  }

  removeAttribute(key: string): void {
    delete this.attributes[key];
    this.updateDraft();
  }

  addAttribute(): void {
    if (!this.newAttrKey) return;

    // Check if attribute is allowed for current tag
    const normalizedKey = this.newAttrKey.trim();
    if (!this.isAttributeAllowed(normalizedKey)) {
      // Show error or prevent adding
      return;
    }

    const value = this.newAttrValue || true;
    this.attributes[normalizedKey] = value;
    this.newAttrKey = '';
    this.newAttrValue = '';
    this.updateDraft();
  }

  // Check if attribute is allowed for current tag
  isAttributeAllowed(attrKey: string): boolean {
    if (!this.tagName || !this.codeAvailableData.length) {
      return true; // Allow all if no restrictions
    }

    // Filter HTML available data and find matching tag
    const htmlData = this.codeAvailableData.filter(this.isHtmlAvailableData);
    const tagData = htmlData.find(item => item.tagName === this.tagName);

    if (!tagData || !tagData.allowedProperties || !Array.isArray(tagData.allowedProperties)) {
      return true; // Allow all if tag not found
    }

    // Normalize attribute key (className -> class)
    const normalizedAttr = attrKey === 'class' ? 'className' : attrKey;
    return tagData.allowedProperties.includes(normalizedAttr as any) || tagData.allowedProperties.includes(attrKey as any);
  }

  toggleCommonAttrs(): void {
    this.showCommonAttrs = !this.showCommonAttrs;
  }

  selectCommonAttr(attr: string): void {
    this.newAttrKey = attr;
    this.newAttrValue = '';
    this.showCommonAttrs = false;
  }

  // Update draft in service (efficient, direct)
  private updateDraft(): void {
    if (!this.draft) return;
    this.pendingDraftUpdate = true;
    this.draftUpdate$.next();
  }

  // CSS declaration management
  onSelectorChange(value: string): void {
    this.selector = value;
    this.updateDraft();
  }

  onDeclPropertyChange(index: number, property: string): void {
    if (this.declarations[index]) {
      this.declarations[index].property = property;
      this.updateDraft();
    }
  }

  onDeclValueChange(index: number, value: string): void {
    if (this.declarations[index]) {
      this.declarations[index].value = value;
      this.updateDraft();
    }
  }

  onDeclImportantChange(index: number, important: boolean): void {
    if (this.declarations[index]) {
      this.declarations[index].important = important;
      this.updateDraft();
    }
  }

  removeDeclaration(index: number): void {
    this.declarations.splice(index, 1);
    this.updateDraft();
  }

  addDeclaration(): void {
    if (!this.newDeclProperty) return;

    this.declarations.push({
      property: this.newDeclProperty,
      value: this.newDeclValue,
      important: this.newDeclImportant,
    });

    this.newDeclProperty = '';
    this.newDeclValue = '';
    this.newDeclImportant = false;
    this.updateDraft();
  }

  trackByDeclIndex(index: number): number {
    return index;
  }

  private flushDraftUpdate(): void {
    if (!this.pendingDraftUpdate || !this.draft) {
      this.pendingDraftUpdate = false;
      return;
    }

    this.pendingDraftUpdate = false;

    if (this.isCss) {
      // CSS mode
      const declarationsCopy = this.declarations.map(decl => ({ ...decl }));
      this.nodeEdit.updateDraft(this.draft.anchorId, {
        selector: this.selector,
        declarations: declarationsCopy,
      });
    } else {
      // HTML mode
      const textContentWithBr = this.convertNewlinesToBr(this.textContent);
      this.nodeEdit.updateDraft(this.draft.anchorId, {
        tagName: this.tagName,
        attributes: { ...this.attributes },
        textContent: textContentWithBr,
      });
    }

    this.refreshPreview();
    this.cdr.markForCheck();
  }

  // Save - commit changes
  onSave(): void {
    if (!this.draft) return;
    this.isClosing = true;
    this.nodeEdit.commit(this.draft.anchorId);
    this.dialogRef.close();
  }

  // Cancel - discard changes
  onCancel(): void {
    if (!this.draft) return;
    this.isClosing = true;
    this.nodeEdit.cancel(this.draft.anchorId);
    this.dialogRef.close();
  }

  // Helper to get attribute entries for display
  get attributeEntries(): Array<{ key: string; value: string | boolean }> {
    return Object.entries(this.attributes).map(([key, value]) => ({ key, value }));
  }

  // TrackBy function for stable rendering
  trackByAttrKey(index: number, item: { key: string; value: string | boolean }): string {
    return item.key;
  }

  // Helper to format attribute value for display
  formatAttrValue(value: string | boolean): string {
    if (typeof value === 'boolean') {
      return value ? 'true' : '';
    }
    return String(value);
  }

  // Type guard to check if available data is HTML
  private isHtmlAvailableData(item: AllLangAvailableData): item is HtmlAvailableData {
    return 'tagName' in item;
  }

  // Get allowed attributes for current tag
  get allowedAttributes(): string[] {
    if (!this.tagName || !this.codeAvailableData.length) {
      // Fallback to common attributes if no data
      return ['class', 'id', 'style', 'title', 'data-test', 'onclick', 'onload', 'href', 'src', 'alt'];
    }

    // Filter HTML available data and find matching tag
    const htmlData = this.codeAvailableData.filter(this.isHtmlAvailableData);
    const tagData = htmlData.find(item => item.tagName === this.tagName);

    if (!tagData || !tagData.allowedProperties || !Array.isArray(tagData.allowedProperties)) {
      // Fallback if tag not found
      return ['class', 'id', 'style', 'title', 'data-test', 'onclick', 'onload', 'href', 'src', 'alt'];
    }

    // Return allowed properties (map some common ones)
    const allowed = tagData.allowedProperties as string[];
    const mapped: string[] = [];

    // Map common properties to attribute names
    allowed.forEach((prop: string | number | symbol) => {
      const propStr = String(prop);
      if (propStr === 'className') {
        mapped.push('class');
      } else if (propStr === 'innerText') {
        // innerText is not an attribute, skip
        return;
      } else {
        mapped.push(propStr);
      }
    });

    return mapped.length > 0 ? mapped : ['class', 'id'];
  }

  // Get common attributes (alias for allowedAttributes for backward compatibility)
  // Filter out already added attributes
  get commonAttrs(): string[] {
    const allowed = this.allowedAttributes;
    const existingKeys = Object.keys(this.attributes);
    // Filter out attributes that are already added
    return allowed.filter(attr => {
      // Check both direct match and className -> class mapping
      const normalizedAttr = attr === 'class' ? 'className' : attr;
      return !existingKeys.includes(attr) && !existingKeys.includes(normalizedAttr);
    });
  }

  // Generate preview code (formatted for readability)
  private buildPreviewCode(): string {
    if (this.isCss) {
      // CSS mode
      if (!this.selector) return '';

      const decls = this.declarations
        .filter(d => d.property && d.value)
        .map(d => {
          const important = d.important ? ' !important' : '';
          return `  ${d.property}: ${d.value}${important};`;
        })
        .join('\n');

      if (!decls) {
        return `${this.selector} {\n}`;
      }

      // Форматируем CSS для читаемости
      return `${this.selector} {\n${decls}\n}`;
    } else {
      // HTML mode
      if (!this.tagName) return '';

      const attrsStr = this.attributeEntries
        .map(attr => {
          if (typeof attr.value === 'boolean') {
            return attr.value ? attr.key : '';
          }
          return `${attr.key}="${this.formatAttrValue(attr.value)}"`;
        })
        .filter(s => s)
        .join(' ');

      const attrs = attrsStr ? ' ' + attrsStr : '';
      // Конвертируем переносы строк в <br> для preview
      const content = this.convertNewlinesToBr(this.textContent || '');

      // Форматируем код: "плотно" (в одну строку), но с переносом после <br> для визуального удобства
      const openTag = `<${this.tagName}${attrs}>`;
      const closeTag = `</${this.tagName}>`;

      if (content) {
        // Заменяем <br> на <br>\n для визуального переноса в превью
        const wrappedContent = content.replace(/<br>/gi, '<br>\n');
        // Добавляем переносы после открывающего и перед закрывающим тегом
        return `${openTag}\n${wrappedContent}\n${closeTag}`;
      }

      return `${openTag}${closeTag}`;
    }
  }

  private refreshPreview(): void {
    const nextPreview = this.buildPreviewCode();
    const nextLanguage: 'html' | 'css' = this.isCss ? 'css' : 'html';

    if (!nextPreview) {
      if (this.previewCode || this.highlightedPreview) {
        this.previewCode = '';
        this.highlightedPreview = '';
      }
      this.previewLanguage = nextLanguage;
      return;
    }

    if (nextPreview === this.previewCode && nextLanguage === this.previewLanguage) {
      return;
    }

    this.previewCode = nextPreview;
    this.previewLanguage = nextLanguage;
    this.highlightedPreview = this.highlightCache.highlight(nextPreview, nextLanguage);
  }

  private computeTextContentLines(value: string): string[] {
    return (value || '').split('\n');
  }
}
