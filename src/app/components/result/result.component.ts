import { Component, Input, OnChanges, OnDestroy, OnInit, SimpleChanges, Output, EventEmitter, ChangeDetectionStrategy, ChangeDetectorRef, HostListener, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { CodingLanguages } from 'node/src/models/enums/coding-languages.enum';
import { Stroke } from 'src/app/types';
import { Subscription } from 'rxjs';
import { CheckTaskResponse, ValidationError, ConsoleLog } from 'src/app/services/api/user/task-check.service';

@Component({
  selector: 'result',
  templateUrl: './result.component.html',
  styleUrls: ['./result.component.scss'],
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ResultComponent implements OnInit, OnChanges, OnDestroy {
  @Input() validationResponse: CheckTaskResponse | null = null;
  @Input() showcaseMode: boolean = false;
  @Output() toggleShowcase = new EventEmitter<void>();


  iframeSrc: SafeResourceUrl | null = null;
  isReady: boolean = false;
  showFallback: boolean = false;
  private blobUrls: string[] = [];

  // Resize logic
  isDragging = false;
  panelHeight = 240; // Intial min-height
  private startY = 0;
  private startHeight = 0;

  get hasFatalValidationError(): boolean {
    return !!this.validationResponse?.errors?.some(e => e.type === 'val-error');
  }

  logs: any[] = [];
  codingLanguages = CodingLanguages;
  activeTab: 'terminal' | 'console' = 'terminal';

  constructor(
    private sanitizer: DomSanitizer,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit() {
    this.handleNewValidationResponse();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['validationResponse']) {
      this.handleNewValidationResponse();
    }
  }

  ngOnDestroy() {
    this.cleanupBlobUrls();
  }

  private handleNewValidationResponse(): void {
    if (!this.validationResponse) return;

    // Update Display
    if (this.validationResponse.outputs.display) {
      const blob = new Blob([this.validationResponse.outputs.display], { type: 'text/html' });
      const blobUrl = URL.createObjectURL(blob);
      this.cleanupBlobUrls();
      this.blobUrls.push(blobUrl);
      this.iframeSrc = this.sanitizer.bypassSecurityTrustResourceUrl(blobUrl);
      this.isReady = true;
    } else {
      this.iframeSrc = null;
      this.isReady = false;
    }

    // Update Console Logs
    this.logs = (this.validationResponse.outputs.console || []).map(log => ({
      type: log.type,
      message: log.content,
      timestamp: new Date().toLocaleTimeString()
    }));


    this.cdr.markForCheck();
  }

  private cleanupBlobUrls(): void {
    for (const url of this.blobUrls) URL.revokeObjectURL(url);
    this.blobUrls = [];
  }

  switchTab(tab: 'terminal' | 'console'): void {
    this.activeTab = tab;
    this.cdr.markForCheck();
  }

  @HostListener('document:mousemove', ['$event'])
  onMouseMove(event: MouseEvent): void {
    if (!this.isDragging) return;
    this.resize(event.clientY);
  }

  @HostListener('document:mouseup')
  onMouseUp(): void {
    this.stopResize();
  }

  @HostListener('document:touchmove', ['$event'])
  onTouchMove(event: TouchEvent): void {
    if (!this.isDragging) return;
    this.resize(event.touches[0].clientY);
  }

  @HostListener('document:touchend')
  onTouchEnd(): void {
    this.stopResize();
  }

  startResize(event: MouseEvent | TouchEvent): void {
    this.isDragging = true;
    this.startY = event instanceof MouseEvent ? event.clientY : event.touches[0].clientY;
    this.startHeight = this.panelHeight;

    // Prevent text selection and iframe interference
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'row-resize';

    // Important: Disable pointer events on iframe while dragging
    const iframe = document.querySelector('.preview-iframe') as HTMLElement;
    if (iframe) iframe.style.pointerEvents = 'none';

    this.cdr.markForCheck();
  }

  private resize(currentY: number): void {
    const deltaY = this.startY - currentY;
    const newHeight = this.startHeight + deltaY;

    // Constraints
    const minHeight = 100;
    const maxHeight = window.innerHeight * 0.7; // 70% of viewport

    if (newHeight >= minHeight && newHeight <= maxHeight) {
      this.panelHeight = newHeight;
      this.cdr.markForCheck();
    }
  }

  private stopResize(): void {
    if (!this.isDragging) return;
    this.isDragging = false;
    document.body.style.userSelect = '';
    document.body.style.cursor = '';

    // Restore iframe pointer events
    const iframe = document.querySelector('.preview-iframe') as HTMLElement;
    if (iframe) iframe.style.pointerEvents = 'auto';

    this.cdr.markForCheck();
  }

  getErrorClass(type: string): string {
    switch (type) {
      case 'val-error': return 'error-val';
      case 'compare-error': return 'error-compare';
      case 'runtime-error': return 'error-runtime';
      case 'hint': return 'hint';
      default: return '';
    }
  }

  getErrorLabel(type: string): string {
    switch (type) {
      case 'val-error': return '[Syntax]';
      case 'compare-error': return '[Task]';
      case 'runtime-error': return '[Runtime]';
      case 'hint': return '[Hint]';
      default: return '[Error]';
    }
  }

  onToggleShowcase(): void {
    this.toggleShowcase.emit();
  }
}