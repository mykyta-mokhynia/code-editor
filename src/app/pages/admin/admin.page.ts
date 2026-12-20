import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Component, DestroyRef, inject, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { UserAuthService } from 'src/app/service/user-auth.service';
import { Router } from '@angular/router';
import { PageState } from 'src/app/models/page-state.enum';
import { CourseService } from 'src/app/services/api/user/course.service';
import { CourseComplete, AdminCourseComplete } from 'node/src/types';
import { CourseLang } from 'node/src/models/tables/course/course_lang';
import { CourseEditorData, LevelEditorData, SubLevelEditorData, CourseSectionStructure, CourseLevelStructure, SubLevelLangData, buildSubLevelEditorData } from 'src/app/components/course-editor/course-editor.component';
import { SectionService } from 'src/app/services/api/user/section.service';
import { SectionComplete } from 'node/src/types';
import { CreateCourseService } from 'src/app/service/create-course.service';
import { interval, throwError, Subscription } from 'rxjs';
import { finalize, map, tap, take, filter, takeWhile, timeout, catchError } from 'rxjs/operators';
import { NavStateService } from 'src/app/services/nav-state.service';
import { CourseEditorComponent } from 'src/app/components/course-editor/course-editor.component';
import { DialogAlertConfirmComponent } from 'src/app/components/dialog-alert-confirm/dialog-alert-confirm.component';
import { presentSnackBar } from 'src/global';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';

@Component({
  selector: 'app-admin',
  templateUrl: './admin.page.html',
  styleUrls: ['./admin.page.scss'],
  standalone: true,
  imports: [CommonModule, CourseEditorComponent]
})
export class AdminPage implements OnInit, OnDestroy {
  
  viewState: 'courses' | 'editor' = 'courses';
  courses: AdminCourseComplete[] = [];
  loading = true;
  editorLoading = false;
  editorMode: 'create' | 'edit' = 'create';
  editingCourseId?: number;
  editorInitialData: CourseEditorData | null = null;
  isSaving = false;
  isTogglingPublish = false;
  currentEditorStage: 'basic-info' | 'structure' = 'basic-info';

  @ViewChild(CourseEditorComponent) courseEditor?: CourseEditorComponent;

  private navSubscription?: Subscription;

  private readonly destroyRef = inject(DestroyRef);

  constructor(
    public userAuthService: UserAuthService,
    private router: Router,
    private courseService: CourseService,
    private sectionService: SectionService,
    private createCourseService: CreateCourseService,
    private navStateService: NavStateService,
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {}

  ngOnInit(): void {
    this.navStateService.setState(PageState.ADMIN);
    this.navSubscription = this.navStateService.back$.subscribe(() => {
      // Если мы в editor, обрабатываем возврат в зависимости от текущего stage
      if (this.viewState === 'editor') {
        if (this.currentEditorStage === 'structure') {
          // Если на structure, возвращаемся в basic-info через метод course-editor
          if (this.courseEditor) {
            this.courseEditor.goBackFromStructure();
          }
        } else {
          // Если на basic-info, закрываем editor и возвращаемся в courses
          this.onCancelEditor();
        }
      } else {
        this.router.navigate(['/home']);
      }
    });

    // Ждем загрузки пользователя - проверяем currentUserComplete каждые 100ms
    interval(100).pipe(
      takeUntilDestroyed(this.destroyRef),
      filter(() => !!this.userAuthService.currentUserComplete),
      take(1),
      timeout(10000), // Таймаут 10 секунд
      catchError((error) => {
        this.loading = false;
        this.showInfoDialog('Loading error', 'Failed to load user. Please refresh the page.');
        return throwError(() => error);
      })
    ).subscribe({
      next: () => {
        this.checkAndLoadCourses();
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  ngOnDestroy(): void {
    this.navSubscription?.unsubscribe();
  }

  private checkAndLoadCourses(): void {
    if (!this.userAuthService.currentUserComplete?.user?.isAdmin) {
      this.router.navigate(['/home']);
      return;
    }
    this.loadCourses();
  }
  
  loadCourses(): void {
    this.loading = true;
    this.courseService
      .getAllCourses()
      .pipe(
        tap({
          error: (err) => console.error('Error loading courses:', err)
        }),
        finalize(() => (this.loading = false))
      )
      .subscribe({
        next: (courses) => {
          this.courses = courses ?? [];
        },
        error: () => {
          this.courses = [];
        }
      });
  }

  get currentUserComplete() {
    return this.userAuthService.currentUserComplete;
  }

  onCreateCourse() {
    this.editorMode = 'create';
    this.editingCourseId = undefined;
    this.editorInitialData = null;
    this.editorLoading = false;
    this.viewState = 'editor';
    // Показываем кнопку назад в nav-module (isTestDetail используется для admin editor)
    this.navStateService.setTestDetail(true);
  }

  onCancelEditor() {
    this.viewState = 'courses';
    this.editingCourseId = undefined;
    this.editorInitialData = null;
    this.editorLoading = false;
    // Скрываем кнопку назад в nav-module (возвращаемся к списку курсов)
    this.navStateService.setTestDetail(false);
  }

  onSaveCourse(courseData: CourseEditorData) {
    if (this.isSaving) {
      return;
    }

    const adminId = this.userAuthService.currentUserComplete?.user?.id;
    if (!adminId) {
      this.showInfoDialog('Save failed', 'Unable to save course: missing admin account.');
      return;
    }

    this.isSaving = true;

    this.createCourseService
      .saveCourse({
        adminId,
        courseId: this.editingCourseId,
        courseData
      })
      .pipe(finalize(() => (this.isSaving = false)))
      .subscribe({
        next: (response) => {
          const firstLangTitle = courseData.courseLangs[0]?.title || 'Untitled Course';
          this.showInfoDialog('Course saved', `Course "${firstLangTitle}" saved successfully.`);
          this.viewState = 'courses';
          this.editingCourseId = response.courseId;
          this.editorInitialData = null;
          // Скрываем кнопку назад в nav-module (возвращаемся к списку курсов)
          this.navStateService.setTestDetail(false);
          this.loadCourses();
        },
        error: (error) => {
          console.error('Error saving course:', error);
          this.showInfoDialog('Save failed', 'Failed to save course. Please try again.');
        }
      });
  }
  
  getDifficultyStars(difficulty: number): number[] {
    return Array(difficulty || 1).fill(0);
  }

  toggleCoursePublished(course: AdminCourseComplete, event: Event): void {
    event.stopPropagation();
    const checkbox = event.target as HTMLInputElement;
    const newIsPublished = checkbox.checked;

    // Оптимистично обновляем UI
    course.course.isPublished = newIsPublished;

    this.isTogglingPublish = true;
    this.courseService
      .toggleCoursePublished(course.course.id, newIsPublished)
      .subscribe({
        next: () => {
          // Успешно обновлено
          this.isTogglingPublish = false;
        },
        error: (error) => {
          console.error('Error toggling course published status:', error);
          // Откатываем изменение при ошибке
          course.course.isPublished = !newIsPublished;
          checkbox.checked = !newIsPublished;
          this.showInfoDialog('Update failed', 'Failed to update course publication status. Please try again.');
          this.isTogglingPublish = false;
        }
      });
  }
  
  editCourse(course: AdminCourseComplete, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const userId = this.userAuthService.currentUserComplete?.user?.id;
    const userLastLangId = this.userAuthService.currentUserComplete?.user?.lastLangId;
    if (!userId || !userLastLangId) {
      return;
    }

    this.editorMode = 'edit';
    this.editingCourseId = course.course.id;
    this.editorLoading = true;
    this.viewState = 'editor';
    // Показываем кнопку назад в nav-module (isTestDetail используется для admin editor)
    this.navStateService.setTestDetail(true);

    this.loadCourseStructure(course).subscribe({
      next: (editorData) => {
        this.editorInitialData = editorData;
        this.editorLoading = false;
      },
      error: (error) => {
        console.error('Error loading course structure for editing:', error);
        this.editorLoading = false;
        this.showInfoDialog('Loading error', 'Failed to load course structure.');
      }
    });
  }
  
  deleteCourse(course: AdminCourseComplete, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    const courseTitle = course.courseLang?.[0]?.title || 'Untitled Course';
    const dialogRef = this.dialog.open(DialogAlertConfirmComponent, {
      width: 'min(460px, 92vw)',
      panelClass: 'custom-dialog-container',
      data: {
        title: 'Delete course',
        message: `Are you sure you want to delete "${courseTitle}"?`,
        confirmText: 'Delete',
        cancelText: 'Cancel',
        showCancel: true,
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().pipe(take(1)).subscribe((confirmed: boolean) => {
      if (!confirmed) {
        return;
      }
      // TODO: Реализовать удаление курса
    });
  }

  /**
   * Загружает полную структуру курса со всеми переводами одним запросом
   * Использует новую функцию getCourseStructureComplete вместо множественных запросов
   */
  private loadCourseStructure(course: AdminCourseComplete | CourseComplete) {
    return this.sectionService.getCourseStructureComplete(course.course.id).pipe(
      map((sections) => {
        return this.buildEditorData(course, sections);
      })
    );
  }

  /**
   * Формирует данные для редактора из полной структуры курса со всеми переводами
   * КРИТИЧНО: Использует оригинальные данные из sections, не копирует массивы
   * Это позволяет избежать потери данных при переключении между sub-level'ами
   */
  private buildEditorData(
    course: AdminCourseComplete | CourseComplete,
    sections: SectionComplete[]
  ): CourseEditorData {
    const primaryLangId = course.courseLang?.[0]?.langId ?? 1;

    const courseLangs = course.courseLang && course.courseLang.length
      ? course.courseLang.map((lang: CourseLang) => ({
          langId: lang.langId,
          title: lang.title ?? '',
          description: lang.description ?? ''
        }))
      : [{ langId: primaryLangId, title: '', description: '' }];

    const levels: LevelEditorData[] = [];
    const structure: CourseSectionStructure[] = [];

    sections.forEach((section, sectionIndex) => {
      // Используем первый доступный перевод для названия секции
      const sectionLangId = section.sectionLangs?.[0]?.langId ?? primaryLangId;
      const sectionTitle = section.sectionLangs?.[0]?.title ?? `Section ${sectionIndex + 1}`;
      const sectionLevels = section.levels ?? [];

      const levelStructures: (CourseLevelStructure & {
        subLevels?: {
          id?: number;
          orderNum: number;
          tempId?: string;
          translations: SubLevelLangData[];
          codingLangIds: number[];
          hasCodeEditor: boolean;
          codeEditorData: any;
        }[];
      })[] = [];

      sectionLevels.forEach(levelComplete => {
        const levelId = levelComplete.level.id;
        // subLevels уже содержатся в levelComplete.subLevels со всеми переводами

        // Формируем subLevelEditors используя единую функцию buildSubLevelEditorData
        const subLevelEditors: SubLevelEditorData[] = levelComplete.subLevels.map(subLevelComplete => 
          buildSubLevelEditorData(subLevelComplete)
        );

        // Формируем structureSubLevels из тех же данных (без копирования)
        const structureSubLevels = subLevelEditors.map((subLevel, index) => {
          const originalSubLevel = levelComplete.subLevels[index]?.subLevel;
          // Маппим includeTask -> hasTask: если includeTask определен, используем его (0/1 -> false/true), иначе используем hasTask из subLevel, иначе по умолчанию true
          const hasTask = typeof originalSubLevel?.includeTask === 'boolean' 
            ? originalSubLevel.includeTask 
            : (typeof subLevel.hasTask === 'boolean' ? subLevel.hasTask : true);
          
          return {
            id: subLevel.id,
            orderNum: subLevel.orderNum,
            translations: subLevel.subLevelLangs, // Оригинальные переводы
            codingLangIds: subLevel.codingLangIds,
            hasCodeEditor: subLevel.hasCodeEditor,
            hasTask: hasTask, // Маппим includeTask -> hasTask
            codeEditorData: subLevel.codeEditorData // Оригинальные задачи
          };
        });

        // Используем первый доступный перевод для названия уровня
        const levelTitle = levelComplete.levelLangs?.[0]?.title || `Level ${levelComplete.level.orderNum}`;
        
        levels.push({
          id: levelId,
          orderNum: levelComplete.level.orderNum,
          title: levelTitle,
          levelLangs: [{
            langId: sectionLangId,
            section: sectionTitle
          }],
          subLevels: subLevelEditors
        });

        // Формируем переводы уровня для всех языков курса
        const levelTranslations = courseLangs.map(lang => {
          // Ищем перевод уровня для текущего языка
          const levelLang = levelComplete.levelLangs.find(ll => ll.langId === lang.langId);
          return {
            langId: lang.langId,
            title: levelLang?.title ?? levelTitle
          };
        });

        levelStructures.push({
          id: levelId,
          orderNum: levelComplete.level.orderNum,
          translations: levelTranslations,
          subLevels: structureSubLevels
        });
      });

      // Формируем переводы секции для всех языков курса
      const sectionTranslations = courseLangs.map(lang => {
        const sectionLang = section.sectionLangs.find(sl => sl.langId === lang.langId);
        return {
          langId: lang.langId,
          title: sectionLang?.title ?? (lang.langId === sectionLangId ? sectionTitle : '')
        };
      });

      structure.push({
        id: section.section.id,
        orderNum: section.section.orderNum ?? sectionIndex + 1,
        title: sectionTitle,
        collapsed: false,
        levels: levelStructures.sort((a, b) => a.orderNum - b.orderNum),
        translations: sectionTranslations
      });
    });

    levels.sort((a, b) => a.orderNum - b.orderNum);
    structure.sort((a, b) => a.orderNum - b.orderNum);

    return {
      coverImage: course.course.coverImage || null,
      difficulty: course.course.difficulty || null,
      isPublished: course.course.isPublished,
      courseLangs,
      structure,
      levels
    };
  }

  private showInfoDialog(title: string, message: string): void {
    const isSuccess = /saved|success/i.test(title);
    const isError = /error|failed/i.test(title);
    const color = isSuccess ? SnackBarColor.SUCCESS : isError ? SnackBarColor.DANGER : SnackBarColor.WARNING;
    presentSnackBar(`${title}: ${message}`, color, this.snackBar, undefined, 3200);
  }
}

