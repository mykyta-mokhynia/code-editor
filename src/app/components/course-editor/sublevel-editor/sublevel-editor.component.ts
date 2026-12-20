import { Component, Input, Output, EventEmitter, OnInit, ViewChild, ElementRef, AfterViewInit, CUSTOM_ELEMENTS_SCHEMA, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SubLevelEditorData } from '../course-editor.component';
import { SubLevelContentStepComponent } from './sublevel-content-step/sublevel-content-step.component';
import { SubLevelCodeStepComponent } from './sublevel-code-step/sublevel-code-step.component';
import { SubLevelTaskStepComponent } from './sublevel-task-step/sublevel-task-step.component';
import { SubLevelViewModeService, WorkspaceMode } from 'src/app/services/course-editor-services/sublevel-view-mode.service';
import { SubLevelLanguageStateService } from 'src/app/services/course-editor-services/sublevel-language-state.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'sublevel-editor',
  templateUrl: './sublevel-editor.component.html',
  styleUrls: ['./sublevel-editor.component.scss'],
  standalone: true,
  imports: [
    CommonModule, 
    SubLevelContentStepComponent, 
    SubLevelTaskStepComponent,
    SubLevelCodeStepComponent
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class SubLevelEditorComponent implements OnInit, AfterViewInit, OnDestroy {
  @Input() subLevel!: SubLevelEditorData;
  @Input() selectedLanguages: number[] = [1];
  @Input() isEditing: boolean = false;
  @Output() save = new EventEmitter<SubLevelEditorData>();
  @Output() cancel = new EventEmitter<void>();

  @ViewChild('editorSwiper') editorSwiper!: ElementRef;
  @ViewChild(SubLevelTaskStepComponent) taskStepComponent?: SubLevelTaskStepComponent;

  currentMode: WorkspaceMode = 'content';
  isMobileLayout = false;
  workingData!: SubLevelEditorData;
  private modeSub?: Subscription;

  constructor(
    private viewModeService: SubLevelViewModeService,
    private languageStateService: SubLevelLanguageStateService
  ) {}

  ngOnInit(): void {
    this.updateResponsiveLayout();
    this.languageStateService.setLanguages(this.subLevel, this.subLevel.subLevelLangs ?? []);
    this.workingData = JSON.parse(JSON.stringify(this.subLevel));
    this.workingData.codingLangIds = this.workingData.codingLangIds ?? [];
    this.workingData.hasCodeEditor = this.workingData.hasCodeEditor ?? false;
    this.modeSub = this.viewModeService.mode$(this.subLevel).subscribe(mode => {
      if (this.currentMode !== mode) {
        this.currentMode = mode;
        this.navigateToSlide(mode, false);
      }
    });
  }

  ngAfterViewInit(): void {
    // Убеждаемся, что swiper инициализирован
    setTimeout(() => {
      if (this.editorSwiper?.nativeElement?.swiper) {
        this.editorSwiper.nativeElement.swiper.update();
      }
    }, 100);
  }

  ngOnDestroy(): void {
    this.modeSub?.unsubscribe();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateResponsiveLayout();
  }

  private updateResponsiveLayout(): void {
    if (typeof window === 'undefined') {
      return;
    }
    this.isMobileLayout = window.innerWidth <= 1024;
  }

  changeMode(mode: WorkspaceMode): void {
    if (mode === 'editor' && (!this.workingData.hasCodeEditor || !this.workingData.codingLangIds || this.workingData.codingLangIds.length === 0)) {
      return; // Не переключаемся, если код-редактор не настроен
    }

    this.viewModeService.setMode(this.subLevel, mode);
    this.navigateToSlide(mode);
  }

  navigateToSlide(mode: WorkspaceMode, updateService: boolean = true): void {
    if (!this.editorSwiper?.nativeElement?.swiper) {
      return;
    }

    const swiperInstance = this.editorSwiper.nativeElement.swiper;
    const slideIndex = mode === 'content' ? 0 : mode === 'task' ? 1 : 2;
    swiperInstance.slideTo(slideIndex);
    if (updateService) {
      this.viewModeService.setMode(this.subLevel, mode);
    }
  }

  onSlideChange(event: any): void {
    const activeIndex = event.target.activeIndex;
    this.currentMode = activeIndex === 0 ? 'content' : activeIndex === 1 ? 'task' : 'editor';
  }

  onContentDataChange(data: SubLevelEditorData): void {
    const previous = this.workingData ?? this.subLevel;

    this.workingData = {
      ...previous,
      ...data,
      codingLangIds: data.codingLangIds ?? previous?.codingLangIds ?? [],
      hasCodeEditor: data.hasCodeEditor ?? previous?.hasCodeEditor ?? false,
      codeEditorData: data.codeEditorData ?? previous?.codeEditorData
    };
  }

  onTaskDataChange(data: SubLevelEditorData): void {
    // Используем данные из события, так как они уже содержат актуальные изменения
    // Делаем глубокое копирование массивов для правильного обновления
    this.workingData = {
      ...this.workingData,
      ...data,
      subLevelLangs: data.subLevelLangs ? [...data.subLevelLangs] : this.workingData.subLevelLangs ?? [],
      codeEditorData: data.codeEditorData ? [...data.codeEditorData] : this.workingData.codeEditorData ?? []
    };
  }

  onCodeComplete(updatedData: SubLevelEditorData): void {
    // Обновляем workingData данными из компонента
    this.workingData = {
      ...updatedData,
      codingLangIds: updatedData.codingLangIds ?? [],
      hasCodeEditor: updatedData.hasCodeEditor ?? false
    };
    this.languageStateService.setLanguages(this.subLevel, updatedData.subLevelLangs ?? []);
    this.onSave();
  }

  onSave(): void {
    // Убеждаемся, что все изменения из task-step сохранены перед сохранением
    if (this.taskStepComponent) {
      this.taskStepComponent.ensureChangesSaved();
    }
    this.save.emit(this.workingData);
  }

  onCancel(): void {
    this.cancel.emit();
  }
}

