import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnInit, Output, OnDestroy } from '@angular/core';
import { filter, take, Subscription, finalize } from 'rxjs';
import { PageState } from 'src/app/models/page-state.enum';
import { CourseService } from '../../services/api/user/course.service';
import { SectionService } from '../../services/api/user/section.service';
import { UserService } from '../../services/api/user/user.service';
import { CourseComplete } from 'node/src/types';
import { SectionComplete } from 'node/src/types';

@Component({
  selector: 'courses',
  templateUrl: './courses.component.html',
  styleUrls: ['./courses.component.scss'],
  standalone: true,
  imports: [CommonModule]
})
export class CoursesComponent implements OnInit, OnDestroy {
  courses: CourseComplete[] = [];

  loading = false; // Начинаем с false, чтобы не скрывать контент при навигации
  showModal = false;
  selectedCourse: CourseComplete | null = null;
  private subscription?: Subscription;
  private coursesLoaded = false; // Флаг для отслеживания успешной загрузки
  safeAreaBottom = 0; // Для учета нижней панели браузера на мобильных
  private updateHandler?: () => void;

  @Input() userId!: number;
  @Input() userLastLangId!: number;
  @Output() changeState: EventEmitter<PageState> = new EventEmitter();
  @Output() selectedCourseId: EventEmitter<number> = new EventEmitter();
  @Output() startCourseRequested = new EventEmitter<{ course: CourseComplete, sections: SectionComplete[] }>();

  constructor(
    private courseService: CourseService,
    private sectionService: SectionService,
    private userService: UserService
  ) { }

  ngOnInit() {
    // Определяем высоту нижней панели браузера на мобильных
    this.updateSafeArea();

    // Обработчики для обновления safe area
    this.updateHandler = () => {
      if (this.showModal) {
        this.updateSafeArea();
      }
    };

    window.addEventListener('resize', this.updateHandler);
    window.addEventListener('orientationchange', this.updateHandler);

    // Для мобильных браузеров, которые изменяют высоту viewport при скролле
    if ((window as any).visualViewport) {
      (window as any).visualViewport.addEventListener('resize', this.updateHandler);
      (window as any).visualViewport.addEventListener('scroll', this.updateHandler);
    }

    // Если курсы уже были загружены глобально, проверяем нужно ли их загрузить снова
    if (this.userService.coursesLoadedOnce) {
      // Если курсы уже загружались ранее, загружаем их без показа глобального loading
      this.loadCourses();
      return;
    }

    // Проверяем, завершена ли проверка пользователя
    if (!this.userService.didLoginCheck) {
      // Если проверка еще не завершена, ждем
      // UserService уже установит isLoadingCourses = true перед завершением checkingAuth
      this.subscription = this.userService.isCheckingAuth$.pipe(
        filter(isChecking => !isChecking),
        take(1)
      ).subscribe(() => {
        // Загружаем курсы сразу после завершения проверки пользователя
        // isLoadingCourses уже установлен в true в UserService
        this.loadCourses();
      });
    } else {
      // Если проверка уже завершена, загружаем курсы
      // isLoadingCourses уже должен быть установлен в UserService
      // setLoadingCourses сам проверит coursesLoadedOnce
      if (!this.userService.coursesLoadedOnce) {
        this.userService.setLoadingCourses(true);
      }
      this.loadCourses();
    }
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();

    // Удаляем обработчики
    if (this.updateHandler) {
      window.removeEventListener('resize', this.updateHandler);
      window.removeEventListener('orientationchange', this.updateHandler);

      if ((window as any).visualViewport) {
        (window as any).visualViewport.removeEventListener('resize', this.updateHandler);
        (window as any).visualViewport.removeEventListener('scroll', this.updateHandler);
      }
    }
  }

  private updateSafeArea(): void {
    // Определяем высоту нижней панели браузера на мобильных устройствах
    if (window.innerWidth <= 768 && this.showModal) {
      // Используем несколько методов для определения высоты нижней панели
      const visualViewport = (window as any).visualViewport;
      let calculatedBottom = 0;

      if (visualViewport) {
        // Метод 1: Visual Viewport API
        const visualHeight = visualViewport.height;
        const windowHeight = window.innerHeight;
        const difference = windowHeight - visualHeight;

        if (difference > 0) {
          calculatedBottom = Math.max(difference, 20);
        }
      }

      // Метод 2: Проверяем реальную высоту viewport через задержку
      // Это помогает поймать момент, когда браузер скрыл/показал панель
      setTimeout(() => {
        if (this.showModal) {
          const currentHeight = window.innerHeight;
          const documentHeight = document.documentElement.clientHeight;
          const heightDiff = currentHeight - documentHeight;

          // Используем большее значение из двух методов
          const finalBottom = Math.max(
            calculatedBottom,
            heightDiff > 0 ? heightDiff + 10 : 20,
            20 // Минимальный отступ
          );

          this.safeAreaBottom = Math.min(finalBottom, 100);
        }
      }, 300);

      // Устанавливаем начальное значение
      this.safeAreaBottom = calculatedBottom || 20;
    } else {
      this.safeAreaBottom = 0;
    }
  }

  private loadCourses(): void {
    if (!this.userId || !this.userLastLangId) {
      this.loading = false;
      // Всегда скрываем loading если нет userId или userLastLangId
      this.userService.setLoadingCourses(false);
      return;
    }

    // Сохраняем флаг первой загрузки ДО асинхронной операции
    // Это важно, так как coursesLoadedOnce может измениться в процессе
    const isFirstLoad = !this.userService.coursesLoadedOnce;

    // isLoadingCourses уже должен быть установлен в UserService при завершении проверки пользователя
    // setLoadingCourses сам проверит coursesLoadedOnce, но вызываем для надежности
    if (isFirstLoad) {
      this.userService.setLoadingCourses(true);
    }

    this.loading = true;

    // Сохраняем флаг isFirstLoad для использования в finalize
    const wasFirstLoad = isFirstLoad;

    // Fallback таймаут на случай, если запрос зависнет
    // Гарантируем, что loading будет скрыт через 10 секунд максимум
    const timeoutId = setTimeout(() => {
      this.loading = false;
      this.userService.setLoadingCourses(false);
    }, 10000);

    this.courseService.getCourses(this.userId, this.userLastLangId)
      .pipe(
        finalize(() => {
          // Отменяем fallback таймаут, так как запрос завершился
          clearTimeout(timeoutId);

          // ВСЕГДА скрываем локальный loading при завершении запроса (успех или ошибка)
          this.loading = false;

          // ВСЕГДА скрываем глобальный loading при завершении запроса
          // Используем задержку только при первой загрузке для плавности перехода
          const hideGlobalLoading = () => {
            this.userService.setLoadingCourses(false);
          };

          if (wasFirstLoad) {
            // Небольшая задержка для плавности перехода при первой загрузке
            setTimeout(hideGlobalLoading, 300);
          } else {
            // Сразу скрываем loading при последующих загрузках
            hideGlobalLoading();
          }
        })
      )
      .subscribe({
        next: (courses) => {
          this.courses = courses;
          this.coursesLoaded = true;
        },
        error: (error) => {
          console.error('Error loading courses:', error);
          this.courses = [];
        }
      });
  }

  openCourseModal(course: CourseComplete, event?: any) {
    if (event) {
      event.stopPropagation();
    }
    this.selectedCourse = course;
    this.showModal = true;
    // Обновляем safe area при открытии модального окна
    setTimeout(() => this.updateSafeArea(), 100);
  }

  closeModal() {
    this.showModal = false;
    this.selectedCourse = null;
  }

  private launchCourse() {
    if (!this.selectedCourse) {
      return;
    }

    this.sectionService.getSectionComplete(
      this.userId,
      this.selectedCourse.course.id,
      this.userLastLangId
    ).subscribe({
      next: (sections) => {
        // Фильтруем секции без активных уровней (уровни уже отфильтрованы на бекенде по isActive)
        const filteredSections = sections.filter(section =>
          section.levels && section.levels.length > 0
        );

        this.startCourseRequested.emit({
          course: this.selectedCourse!,
          sections: filteredSections
        });
      }
    });
  }

  startCourse() {
    this.launchCourse();
  }

  getStartButtonLabel(): string {
    const completed = this.selectedCourse?.userCourse?.levelsComplete ?? 0;
    const total = this.selectedCourse?.course?.levelCount ?? 0;

    if (!total || completed <= 0) {
      return 'Start Course';
    }

    if (completed >= total) {
      return 'Restart Course';
    }

    return 'Continue Course';
  }

  toggleFavorite(course: CourseComplete, event: Event) {
    event.stopPropagation();

    if (!course.userCourse) {
      course.userCourse = {
        id: 0,
        courseId: course.course.id,
        userId: this.userId,
        isFavourite: true,
        levelsComplete: 0
      };
    }

    const newFavoriteStatus = !course.userCourse.isFavourite;

    this.courseService.toggleFavourite(this.userId, course.course.id, newFavoriteStatus).subscribe({
      next: () => {
        course.userCourse!.isFavourite = newFavoriteStatus;
      },
      error: (error) => {
        console.error('Error toggling favorite:', error);
      }
    });
  }

  get filteredCourses(): CourseComplete[] {
    // Автоматически показываем курсы на языке пользователя, либо все доступные 
    // (бэкенд уже возвращает только один лучший перевод для каждого курса)
    return this.courses;
  }

  getDifficultyStars(difficulty: number): number[] {
    const starCount = Math.min(Math.max(difficulty, 1), 5);
    return Array(starCount).fill(0);
  }

  updateCourseData(updatedCourse: CourseComplete) {
    const courseIndex = this.courses.findIndex(course => course.course.id === updatedCourse.course.id);
    if (courseIndex !== -1) {
      this.courses[courseIndex] = { ...this.courses[courseIndex], ...updatedCourse };
    }
  }

  refreshCourses() {
    // При обновлении курсов не показываем глобальный loading, используем локальный
    if (this.userId && this.userLastLangId) {
      this.loading = true;

      this.courseService.getCourses(this.userId, this.userLastLangId).subscribe({
        next: (courses) => {
          this.courses = courses;
          this.loading = false;
          this.coursesLoaded = true;
        },
        error: (error) => {
          console.error('Error refreshing courses:', error);
          this.courses = [];
          this.loading = false;
        }
      });
    }
  }
}
