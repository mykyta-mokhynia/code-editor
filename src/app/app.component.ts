import { ChangeDetectorRef, Component, HostListener, OnDestroy, OnInit } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, Subscription } from 'rxjs';
import { register } from 'swiper/element/bundle';
import { PageState } from './models/page-state.enum';
import { NavStateService } from './services/nav-state.service';
import { UserService } from './services/api/user/user.service';
import { ThemeService } from './services/theme.service';

register();

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent implements OnInit, OnDestroy {
  private subscriptions = new Subscription();
  private readonly navHiddenRoutes = new Set(['/user-login', '/not-found', '/error', '/offline']);

  currentState: PageState = PageState.COURSES;
  isTestDetail = false;
  showNav = true;
  showBottomNav = false;
  isMobileViewport = false;
  isCheckingAuth = true;
  isLoadingCourses = false;
  loadingText = 'LOADING USER...';
  activeBottomTab: 'courses' | 'leaderboard' | 'dashboard' = 'courses';

  PageState = PageState;

  constructor(
    private router: Router,
    private navStateService: NavStateService,
    private cdr: ChangeDetectorRef,
    private userService: UserService,
    private themeService: ThemeService
  ) {
    // Initialize theme service to apply theme on app start
    this.themeService.getCurrentTheme();
  }

  ngOnInit(): void {
    this.updateViewportState();
    const initialUrl = this.normalizeUrl(this.router.url);
    this.showNav = !this.navHiddenRoutes.has(initialUrl);
    this.updateBottomNavState(initialUrl);

    // Подписываемся на состояние проверки аутентификации
    this.subscriptions.add(
      this.userService.isCheckingAuth$.subscribe(isChecking => {
        Promise.resolve().then(() => {
          this.isCheckingAuth = isChecking;
          // Когда проверка пользователя завершена, меняем текст на загрузку курсов
          if (!isChecking && this.isLoadingCourses) {
            this.loadingText = 'LOADING COURSES...';
          } else if (!isChecking && !this.isLoadingCourses) {
            // Если оба false, значит все загружено
            this.loadingText = '';
          }
          this.updateBottomNavState();
          this.cdr.detectChanges();
        });
      })
    );

    // Подписываемся на состояние загрузки курсов
    this.subscriptions.add(
      this.userService.isLoadingCourses$.subscribe(isLoading => {
        Promise.resolve().then(() => {
          this.isLoadingCourses = isLoading;
          // Обновляем текст в зависимости от состояния
          if (isLoading) {
            this.loadingText = 'LOADING COURSES...';
          } else if (!this.isCheckingAuth && !isLoading) {
            // Если оба false, значит все загружено
            this.loadingText = '';
          }
          this.cdr.detectChanges();
        });
      })
    );

    this.subscriptions.add(
      this.navStateService.state$.subscribe(state => {
        // Используем setTimeout чтобы избежать ExpressionChangedAfterItHasBeenCheckedError
        Promise.resolve().then(() => {
          this.currentState = state;
          this.updateBottomNavState();
          this.cdr.detectChanges();
        });
      })
    );

    this.subscriptions.add(
      this.navStateService.isTestDetail$.subscribe(isDetail => {
        Promise.resolve().then(() => {
          this.isTestDetail = isDetail;
          this.cdr.detectChanges();
        });
      })
    );

    this.subscriptions.add(
      this.router.events
        .pipe(filter(event => event instanceof NavigationEnd))
        .subscribe((event) => {
          const url = this.normalizeUrl((event as NavigationEnd).urlAfterRedirects);
          this.showNav = !this.navHiddenRoutes.has(url);
          this.updateBottomNavState(url);
        })
    );

    // Подписываемся на изменения темы для обновления Safari meta тегов
    this.subscriptions.add(
      this.themeService.theme$.subscribe(theme => {
        // Принудительно обновляем meta теги при изменении темы
        this.updateSafariTheme(theme);
      })
    );
  }

  private updateSafariTheme(theme: 'light' | 'dark'): void {
    // Используем более агрессивный метод обновления для Safari
    const bgColor = theme === 'dark' ? '#0F1117' : '#F6F4FA';
    
    // Обновляем theme-color
    let themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', bgColor);
    } else {
      themeColorMeta = document.createElement('meta');
      themeColorMeta.setAttribute('name', 'theme-color');
      themeColorMeta.setAttribute('content', bgColor);
      document.head.appendChild(themeColorMeta);
    }

    // Обновляем apple-mobile-web-app-status-bar-style
    let statusBarMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    const statusBarStyle = theme === 'dark' ? 'black-translucent' : 'default';
    if (statusBarMeta) {
      statusBarMeta.setAttribute('content', statusBarStyle);
    } else {
      statusBarMeta = document.createElement('meta');
      statusBarMeta.setAttribute('name', 'apple-mobile-web-app-status-bar-style');
      statusBarMeta.setAttribute('content', statusBarStyle);
      document.head.appendChild(statusBarMeta);
    }

    // Для Safari также обновляем цвет через CSS переменную на body
    document.body.style.backgroundColor = bgColor;
    
    // Принудительно обновляем viewport для Safari (может помочь с обновлением)
    if (navigator.userAgent.match(/iPhone|iPad|iPod/i)) {
      const viewport = document.querySelector('meta[name="viewport"]');
      if (viewport) {
        const content = viewport.getAttribute('content');
        viewport.setAttribute('content', content + '');
      }
    }
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateViewportState();
    this.updateBottomNavState();
  }

  onNavBackClick(targetState: PageState | Event): void {
    if (typeof targetState === 'number') {
      this.navStateService.requestBack(targetState as PageState);
    }
  }

  navigateBottomTab(tab: 'courses' | 'leaderboard' | 'dashboard'): void {
    const routeMap: Record<typeof tab, string> = {
      courses: '/home',
      leaderboard: '/leaderboard',
      dashboard: '/dashboard'
    };

    const targetRoute = routeMap[tab];
    if (this.router.url !== targetRoute) {
      this.router.navigateByUrl(targetRoute);
    }
  }

  get showCoursesLoadingOverlay(): boolean {
    return !this.isCheckingAuth &&
      this.isLoadingCourses &&
      this.normalizeUrl(this.router.url) === '/home';
  }

  private updateViewportState(): void {
    this.isMobileViewport = window.innerWidth <= 768;
  }

  private updateBottomNavState(url: string = this.router.url): void {
    const normalizedUrl = this.normalizeUrl(url);
    this.activeBottomTab = this.getBottomTabForUrl(normalizedUrl);

    const isBottomNavRoute =
      normalizedUrl === '/home' ||
      normalizedUrl === '/leaderboard' ||
      normalizedUrl === '/dashboard';

    const isNestedCourseFlow = normalizedUrl === '/home' && this.currentState !== PageState.COURSES;

    this.showBottomNav =
      this.showNav &&
      !this.isCheckingAuth &&
      this.isMobileViewport &&
      isBottomNavRoute &&
      !isNestedCourseFlow;
  }

  private getBottomTabForUrl(url: string): 'courses' | 'leaderboard' | 'dashboard' {
    if (url === '/leaderboard') {
      return 'leaderboard';
    }

    if (url === '/dashboard') {
      return 'dashboard';
    }

    return 'courses';
  }

  private normalizeUrl(url: string): string {
    return url.split('?')[0].split('#')[0] || '/home';
  }
}
