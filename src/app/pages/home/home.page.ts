import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { trigger, transition, style, animate } from '@angular/animations';
import { UserAuthService } from 'src/app/service/user-auth.service';
import { CourseComplete } from 'node/src/types';
import { SectionComplete } from 'node/src/types';
import { LevelComplete } from 'node/src/types';
import { PageState } from 'src/app/models/page-state.enum';
import { SubLevelService } from 'src/app/services/api/user/sub-level.service';
import { LevelService } from 'src/app/services/api/user/level.service';
import { NavStateService } from 'src/app/services/nav-state.service';
import { Subscription } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { CourseService } from 'src/app/services/api/user/course.service';
import { SectionService } from 'src/app/services/api/user/section.service';
import { CoursesComponent } from 'src/app/components/courses/courses.component';
import { LevelsComponent } from 'src/app/components/levels/levels.component';
import { LevelComponent } from 'src/app/components/level/level.component';

@Component({
  selector: 'home-page',
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
  standalone: true,
  imports: [CommonModule, CoursesComponent, LevelsComponent, LevelComponent],
  animations: [
    trigger('fadeInOut', [
      transition(':enter', [
        style({ opacity: 0 }),
        animate('150ms ease-in', style({ opacity: 1 }))
      ]),
      transition(':leave', [
        animate('350ms ease-out', style({ opacity: 0 }))
      ])
    ])
  ]
})
export class HomePage implements OnInit, OnDestroy {
  @ViewChild(CoursesComponent) coursesComponent!: CoursesComponent;
  @ViewChild(LevelComponent, { static: false }) levelComponent!: LevelComponent;
  
  viewState: 'courses' | 'levels' | 'level' = 'courses';
  selectedCourse: CourseComplete | null = null;
  selectedSections: SectionComplete[] | null = null;
  selectedLevelsFlat: LevelComplete[] = [];
  selectedLevelId: number | null = null;
  selectedLevelSection: string | null = null;
  selectedLevelSectionOrder: number | null = null;
  selectedLevelOrderInSection: number | null = null;
  loadingPage: string | null = null;
  selectedSubLevels: any[] | null = null;
  private pendingCourseId: number | null = null;

  private navSubscription?: Subscription;
  private authReadySubscription?: Subscription;
  private routeParamsSubscription?: Subscription;

  constructor(
    public userAuthService: UserAuthService,
    private subLevelService: SubLevelService,
    private levelService: LevelService,
    private navStateService: NavStateService,
    private route: ActivatedRoute,
    private router: Router,
    private courseService: CourseService,
    private sectionService: SectionService
  ) {}
  
  ngOnInit(): void {
    this.syncNavState();
    this.navSubscription = this.navStateService.back$.subscribe(state => {
      this.onNavBackClick(state);
    });

    this.routeParamsSubscription = this.route.paramMap.subscribe(paramMap => {
      this.pendingCourseId = this.parseCourseId(paramMap.get('courseId'));

      if (this.pendingCourseId) {
        this.loadingPage = 'levels';
        void this.tryOpenPendingCourse();
      } else if (this.viewState !== 'courses') {
        this.resetState();
      }
    });

    this.authReadySubscription = this.userAuthService.fAuthStateChangedObservable.subscribe(() => {
      if (this.pendingCourseId) {
        void this.tryOpenPendingCourse();
      }
    });

    this.userAuthService.logoutObservable.subscribe((logout: boolean) => {
      if (logout) {
        this.resetState();
      }
    });
  }

  ngOnDestroy(): void {
    this.navSubscription?.unsubscribe();
    this.authReadySubscription?.unsubscribe();
    this.routeParamsSubscription?.unsubscribe();
  }

  private resetState(): void {
    this.viewState = 'courses';
    this.selectedCourse = null;
    this.selectedSections = null;
    this.selectedLevelsFlat = [];
    this.selectedLevelId = null;
    this.selectedLevelSection = null;
    this.selectedLevelSectionOrder = null;
    this.selectedLevelOrderInSection = null;
    this.loadingPage = null;
    this.selectedSubLevels = null;
    this.syncNavState();
  }

  private rebuildLevelCaches(): void {
    this.selectedLevelsFlat = [];

    if (!this.selectedSections) {
      return;
    }

    for (const section of this.selectedSections) {
      const levels = section.levels ?? [];
      for (const level of levels) {
        this.selectedLevelsFlat.push(level);
      }
    }
  }

  get currentUserComplete() {
    return this.userAuthService.currentUserComplete;
  }

  get isOpeningCourseFromRoute(): boolean {
    return this.pendingCourseId !== null && this.viewState === 'courses';
  }

  private parseCourseId(value: string | null): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  private syncCourseRoute(courseId: number | null, replaceUrl = false): void {
    const targetUrl = courseId ? `/home/course/${courseId}` : '/home';

    if (this.router.url === targetUrl) {
      return;
    }

    this.router.navigate(courseId ? ['/home', 'course', courseId] : ['/home'], {
      replaceUrl
    });
  }

  private async tryOpenPendingCourse(): Promise<void> {
    if (!this.pendingCourseId || !this.currentUserComplete?.user) {
      return;
    }

    const { id: userId, lastLangId } = this.currentUserComplete.user;
    const targetCourseId = this.pendingCourseId;

    if (this.selectedCourse?.course.id === targetCourseId && this.selectedSections?.length) {
      if (this.loadingPage) {
        return;
      }

      if (this.viewState !== 'levels') {
        this.viewState = 'levels';
        this.syncNavState();
      }
      return;
    }

    this.loadingPage = 'levels';

    this.courseService.getCourses(userId, lastLangId).subscribe({
      next: (courses) => {
        const course = courses.find(item => item.course.id === targetCourseId);

        if (!course) {
          this.loadingPage = null;
          this.syncCourseRoute(null, true);
          return;
        }

        this.sectionService.getSectionComplete(userId, targetCourseId, lastLangId).subscribe({
          next: (sections) => {
            this.loadingPage = null;
            this.onStartCourse({
              course,
              sections
            });
          },
          error: (error) => {
            console.error('Error loading course sections from dashboard link:', error);
            this.loadingPage = null;
            this.syncCourseRoute(null, true);
          }
        });
      },
      error: (error) => {
        console.error('Error loading course from dashboard link:', error);
        this.loadingPage = null;
        this.syncCourseRoute(null, true);
      }
    });
  }

  onStartCourse(event: { course: CourseComplete; sections: SectionComplete[] }) {
    this.loadingPage = 'levels';
    this.selectedCourse = event.course;
    // Дополнительная фильтрация: убираем секции без активных уровней
    // (на бекенде уже отфильтрованы, но на всякий случай еще раз проверим)
    this.selectedSections = event.sections.filter(section => 
      section.levels && section.levels.length > 0
    );
    this.rebuildLevelCaches();
    this.syncCourseRoute(event.course.course.id);

    setTimeout(() => {
      this.viewState = 'levels';
      this.syncNavState();
      setTimeout(() => {
        this.loadingPage = null;
        this.closeCoursesModal();
      }, 400);
    }, 500);
  }

  goBackToCourses() {
    this.resetState();
    this.syncCourseRoute(null);
    if (this.coursesComponent && typeof this.coursesComponent.refreshCourses === 'function') {
      this.coursesComponent.refreshCourses();
    }
  }

  onChooseSubLevel(event: { id: number; section: string; sectionOrder: number; orderInSection: number }) {
    if (this.loadingPage) {
      return;
    }

    // Если кликаем на тот же уровень, который уже открыт, не нужно загружать заново
    if (this.selectedLevelId === event.id && this.viewState === 'level' && this.selectedSubLevels) {
      return;
    }

    // Сохраняем информацию о выбранном уровне
    this.selectedLevelId = event.id;
    this.selectedLevelSection = event.section;
    this.selectedLevelSectionOrder = event.sectionOrder;
    this.selectedLevelOrderInSection = event.orderInSection;

    // Показываем loading сразу, чтобы предотвратить мигание
    this.loadingPage = 'level';

    // Если кликаем на другой уровень, сбрасываем состояние синхронно
    // но viewState меняем только после загрузки данных
    if (this.viewState === 'level') {
      this.selectedSubLevels = null;
    }

    this.subLevelService.getSubLevels(event.id, this.currentUserComplete.user.id).subscribe({
      next: (subLevels) => {
        // Создаем новый массив, чтобы гарантировать изменение ссылки для OnPush
        this.selectedSubLevels = subLevels ? [...(subLevels || [])] : [];

        // Ждем завершения анимации вступления popup (150ms) перед переключением viewState
        setTimeout(() => {
          // Если мы были на level и выбрали другой, сначала возвращаемся на levels
          // чтобы компонент level создался заново
          if (this.viewState === 'level') {
            this.viewState = 'levels';
            setTimeout(() => {
              this.viewState = 'level';
              this.syncNavState();
              setTimeout(() => {
                this.loadingPage = null;
              }, 350);
            }, 100);
          } else {
            // Если мы были на levels, сразу переключаемся на level
            this.viewState = 'level';
            this.syncNavState();
            setTimeout(() => {
              this.loadingPage = null;
            }, 350);
          }
        }, 150); // Ждем завершения анимации вступления
      },
      error: (error) => {
        console.error('Error loading sub-levels:', error);
        this.loadingPage = null;
      }
    });
  }

  goBackToLevels() {
    this.viewState = 'levels';
    this.selectedLevelId = null;
    this.syncNavState();
  }

  onLevelCompleted(levelId: number) {
    const completedLevel = this.selectedLevelsFlat.find(level => level.level.id === levelId);
    if (completedLevel) {
      if (!completedLevel.userLevel) {
        completedLevel.userLevel = {
          id: 0,
          levelId,
          userId: this.currentUserComplete.user.id,
          isComplete: true
        };
      } else {
        completedLevel.userLevel.isComplete = true;
      }
    }

    // Обновляем статус завершения на сервере
    if (this.selectedCourse) {
      const firebaseUser = this.userAuthService.auth.currentUser;

      if (!firebaseUser) {
        this.updateCourseData();
      } else {
        this.userAuthService.createIdToken()
          .then((idToken: any) => {
            this.levelService.setLevelComplete(
              this.currentUserComplete.user.id,
              this.selectedCourse!.course.id,
              levelId,
              true,
              firebaseUser.uid,
              String(idToken)
            ).subscribe({
              next: (response) => {
                // Обновляем локальное состояние с данными с сервера
                if (response.data.userCourse) {
                  if (!this.selectedCourse!.userCourse) {
                    this.selectedCourse!.userCourse = {
                      id: 0,
                      courseId: this.selectedCourse!.course.id,
                      userId: this.currentUserComplete.user.id,
                      isFavourite: false,
                      levelsComplete: response.data.userCourse.levelsComplete
                    };
                  } else {
                    this.selectedCourse!.userCourse.levelsComplete = response.data.userCourse.levelsComplete;
                  }
                }
                this.updateCourseData();
              },
              error: (error) => {
                console.error('Error updating level completion on server:', error);
                // Обновляем локальное состояние даже при ошибке
                this.updateCourseData();
              }
            });
          })
          .catch((error) => {
            console.error('Failed to get Firebase token for level completion:', error);
            this.updateCourseData();
          });
      }
    } else {
      this.updateCourseData();
    }

    this.goBackToLevels();
  }

  updateCourseData() {
    if (this.selectedCourse && this.selectedLevelsFlat.length) {
      const completedLevelsCount = this.selectedLevelsFlat.filter(level => level.userLevel?.isComplete).length;

      if (!this.selectedCourse.userCourse) {
        this.selectedCourse.userCourse = {
          id: 0,
          courseId: this.selectedCourse.course.id,
          userId: this.currentUserComplete.user.id,
          isFavourite: false,
          levelsComplete: completedLevelsCount
        };
      } else {
        this.selectedCourse.userCourse.levelsComplete = completedLevelsCount;
      }

      // Обновление levels_complete происходит автоматически через setLevelComplete при завершении уровня
      // Здесь только обновляем локальное состояние

      if (this.coursesComponent) {
        this.coursesComponent.updateCourseData(this.selectedCourse);
      }
    }
  }

  closeCoursesModal() {
    if (this.coursesComponent) {
      this.coursesComponent.closeModal();
    }
  }

  getSelectedLevelCompletionStatus(): boolean {
    if (!this.selectedLevelId) {
      return false;
    }

    const level = this.selectedLevelsFlat.find(lvl => lvl.level.id === this.selectedLevelId);
    return level?.userLevel?.isComplete || false;
  }

  getCurrentPageState(): PageState {
    switch (this.viewState) {
      case 'courses':
        return PageState.COURSES;
      case 'levels':
        return PageState.LEVELS;
      case 'level':
        return PageState.LEVEL;
      default:
        return PageState.COURSES;
    }
  }

  onNavBackClick(targetState: PageState) {
    // If we're in level state, delegate to level component first
    // targetState will be LEVEL when nav-module emits for LEVEL state (after our fix)
    if (targetState === PageState.LEVEL && this.viewState === 'level') {
      // Check if levelComponent is available (ViewChild might not be initialized immediately)
      if (this.levelComponent && typeof this.levelComponent.handleBackClick === 'function') {
        const handledInternally = this.levelComponent.handleBackClick();
        if (handledInternally) {
          // Level component handled navigation internally (e.g., result->editor, editor->content, content->previous sub-level)
          return;
        } else {
          // Level component wants to go back to levels (first sub-level on content)
          this.goBackToLevels();
          return;
        }
      } else {
        // If levelComponent is not available yet, fall back to going to levels
        // This shouldn't normally happen, but provides a fallback
        console.warn('LevelComponent not available for back navigation, falling back to levels');
        this.goBackToLevels();
        return;
      }
    }
    
    // Otherwise, handle normal navigation
    switch (targetState) {
      case PageState.COURSES:
        this.goBackToCourses();
        break;
      case PageState.LEVELS:
        this.goBackToLevels();
        break;
      default:
        this.goBackToCourses();
    }
  }

  private syncNavState(): void {
    this.navStateService.setState(this.getCurrentPageState());
  }
} 