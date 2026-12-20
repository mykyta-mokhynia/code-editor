import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Router } from "@angular/router";
import { BehaviorSubject, Observable, map, tap, switchMap, catchError, throwError, take, filter } from "rxjs";
import { environment } from "../../../../environments/environment";
import * as fAuth from "firebase/auth";

export interface ApiUser {
  id: number;
  uid: string;
  email: string;
  nickname: string;
  lastLangId: number;
  iconId?: number;
  isAdmin: boolean;
}

interface LoginResponse {
  message: string;
  user: ApiUser;
}

interface CreateUserResponse {
  message: string;
  user: ApiUser;
}

interface ForgotPasswordResponse {
  message: string;
}

interface UserCompleteResponse {
  user: ApiUser;
}

@Injectable({
  providedIn: "root"
})
export class UserService {
  private readonly storageKey = "bl-user-session";
  private readonly redirectKey = "bl-post-login-redirect";
  private readonly apiUrl = environment.apiUrl;

  private _auth: fAuth.Auth | null = null;
  private get auth(): fAuth.Auth {
    if (!this._auth) {
      this._auth = fAuth.getAuth();
    }
    return this._auth;
  }

  private userSubject = new BehaviorSubject<ApiUser | null>(null);
  private logoutSubject = new BehaviorSubject<boolean>(false);
  private authStateSubject = new BehaviorSubject<fAuth.User | null>(null);
  private checkingAuthSubject = new BehaviorSubject<boolean>(true);
  private loadingCoursesSubject = new BehaviorSubject<boolean>(false);

  public didLoginCheck = false;
  public coursesLoadedOnce = false; // Флаг для отслеживания первой загрузки курсов (публичный для проверки в компонентах)

  readonly user$ = this.userSubject.asObservable();
  readonly logout$ = this.logoutSubject.asObservable();
  readonly authState$ = this.authStateSubject.asObservable();
  readonly isCheckingAuth$ = this.checkingAuthSubject.asObservable();
  readonly isLoadingCourses$ = this.loadingCoursesSubject.asObservable();

  setLoadingCourses(isLoading: boolean): void {
    // Если курсы уже загружались ранее и мы хотим показать loading, не показываем его
    if (isLoading && this.coursesLoadedOnce) {
      return;
    }

    // ВСЕГДА обновляем состояние loading
    // Когда isLoading = false, ВСЕГДА скрываем loading независимо от coursesLoadedOnce
    this.loadingCoursesSubject.next(isLoading);

    // Отмечаем что курсы были загружены хотя бы раз когда loading завершается
    if (!isLoading && !this.coursesLoadedOnce) {
      this.coursesLoadedOnce = true;
    }
  }

  constructor(private http: HttpClient, private router: Router) {
    // Firebase теперь инициализирован в main.ts, поэтому можем безопасно использовать auth
    this.initializeFirebaseAuth();
    this.restoreSession();
  }

  private initializeFirebaseAuth(): void {
    // Устанавливаем состояние загрузки
    this.checkingAuthSubject.next(true);
    const checkStartTime = Date.now();
    const minLoadingTime = 1000; // Минимальное время показа loading - 1 секунда

    // Слушаем изменения состояния аутентификации Firebase
    this.auth.onAuthStateChanged(async (fAuthUser: fAuth.User | null) => {
      this.authStateSubject.next(fAuthUser);

      if (fAuthUser) {
        try {
          await this.loadUserFromBackend(fAuthUser);

          // Ждем минимум 1 секунду перед скрытием loading
          const elapsed = Date.now() - checkStartTime;
          const remainingTime = Math.max(0, minLoadingTime - elapsed);

          await new Promise(resolve => setTimeout(resolve, remainingTime));

          // Завершаем проверку пользователя
          this.didLoginCheck = true;

          // Сразу начинаем загрузку курсов чтобы избежать мерцания
          // Используем setLoadingCourses вместо прямого вызова next, чтобы логика работала корректно
          if (!this.coursesLoadedOnce) {
            this.setLoadingCourses(true);
          }

          // Теперь можем скрыть checkingAuth - loading продолжит показываться через isLoadingCourses
          this.checkingAuthSubject.next(false);

          // Редирект при автовходе после загрузки пользователя
          // Используем очередь микрозадач чтобы дать время роутеру обновиться
          Promise.resolve().then(() => {
            setTimeout(() => {
              const currentUrl = this.normalizeUrl(this.router.url);
              // Редиректим с public/system страниц на основной раздел после восстановления сессии
              if (currentUrl === '/' || this.isPublicRoute(currentUrl)) {
                const target = this.consumeRedirect();
                if (target && this.isAllowedPostLoginRedirect(target)) {
                  this.router.navigateByUrl(target);
                } else {
                  this.router.navigateByUrl('/home');
                }
              }
            }, 100);
          });
        } catch (error) {
          console.error('Failed to load user from backend:', error);

          // Ждем минимум 1 секунду перед скрытием loading
          const elapsed = Date.now() - checkStartTime;
          const remainingTime = Math.max(0, minLoadingTime - elapsed);

          await new Promise(resolve => setTimeout(resolve, remainingTime));

          // Завершаем проверку даже при ошибке
          this.didLoginCheck = true;
          // При ошибке не начинаем загрузку курсов
          this.checkingAuthSubject.next(false);
          this.loadingCoursesSubject.next(false);
          this.logout(false);
        }
      } else {
        this.userSubject.next(null);
        localStorage.removeItem(this.storageKey);

        // Ждем минимум 1 секунду перед скрытием loading
        const elapsed = Date.now() - checkStartTime;
        const remainingTime = Math.max(0, minLoadingTime - elapsed);

        setTimeout(() => {
          // Завершаем проверку и скрываем loading
          this.didLoginCheck = true;
          this.checkingAuthSubject.next(false);

          // Редиректим на user-login если пользователь не авторизован
          Promise.resolve().then(() => {
            setTimeout(() => {
              const currentUrl = this.router.url;
              if (currentUrl !== '/user-login' && !currentUrl.startsWith('/user-login')) {
                const normalizedCurrentUrl = this.normalizeUrl(currentUrl);
                if (!this.isPublicRoute(normalizedCurrentUrl)) {
                  this.rememberRedirect(normalizedCurrentUrl);
                  this.router.navigateByUrl('/user-login');
                }
              }
            }, 100);
          });
        }, remainingTime);
      }
    });
  }

  private async loadUserFromBackend(fAuthUser: fAuth.User): Promise<void> {
    const idToken = await this.getIdToken();
    const languageId = 1; // Можно сделать настраиваемым

    return new Promise((resolve, reject) => {
      this.http
        .post<UserCompleteResponse>(`${this.apiUrl}/getOrCreateUserComplete`, {
          uid: fAuthUser.uid,
          idToken,
          languageId
        })
        .subscribe({
          next: (response) => {
            this.userSubject.next(response.user);
            localStorage.setItem(this.storageKey, JSON.stringify(response.user));


            resolve();
          },
          error: (error) => {
            console.error('Failed to get user from backend:', error);
            reject(error);
          }
        });
    });
  }

  private getIdToken(): Promise<string> {
    const user = this.auth.currentUser;
    if (!user) {
      return Promise.reject(new Error('No authenticated user'));
    }
    return fAuth.getIdToken(user, false);
  }

  private restoreSession(): void {
    const raw = localStorage.getItem(this.storageKey);
    if (raw) {
      try {
        const user: ApiUser = JSON.parse(raw);
        // Временно устанавливаем пользователя для быстрого доступа
        // Firebase onAuthStateChanged обновит его после проверки токена
        this.userSubject.next(user);
      } catch {
        localStorage.removeItem(this.storageKey);
        this.userSubject.next(null);
      }
    }
  }

  get currentUser(): ApiUser | null {
    return this.userSubject.value;
  }

  get isAuthenticated(): boolean {
    return !!this.userSubject.value;
  }

  rememberRedirect(url: string): void {
    const normalizedUrl = this.normalizeUrl(url);
    if (!this.isAllowedPostLoginRedirect(normalizedUrl)) {
      return;
    }

    sessionStorage.setItem(this.redirectKey, normalizedUrl);
  }

  private consumeRedirect(): string {
    const target = sessionStorage.getItem(this.redirectKey);
    if (target) {
      sessionStorage.removeItem(this.redirectKey);
      const normalizedTarget = this.normalizeUrl(target);
      return this.isAllowedPostLoginRedirect(normalizedTarget) ? normalizedTarget : "/home";
    }
    return "/home";
  }

  private normalizeUrl(url: string): string {
    return url.split('?')[0].split('#')[0] || '/';
  }

  private isPublicRoute(url: string): boolean {
    return url === '/user-login' || url === '/not-found' || url === '/error' || url === '/offline';
  }

  private isAllowedPostLoginRedirect(url: string): boolean {
    if (!url || this.isPublicRoute(url)) {
      return false;
    }

    return (
      url === '/home' ||
      url.startsWith('/home/') ||
      url === '/dashboard' ||
      url === '/leaderboard' ||
      url === '/test' ||
      url === '/admin'
    );
  }

  /**
   * Вход через Firebase, затем получение пользователя с бэкенда
   */
  login(email: string, password: string): Observable<ApiUser> {
    return new Observable((observer) => {
      fAuth.signInWithEmailAndPassword(this.auth, email, password)
        .then(async (userCredential) => {
          // Firebase успешно авторизовал, загружаем пользователя с бэка
          try {
            await this.loadUserFromBackend(userCredential.user);

            // Ждем обновления пользователя в userSubject
            this.user$
              .pipe(
                filter(user => user !== null),
                take(1)
              )
              .subscribe({
                next: (user) => {
                  observer.next(user!);
                  observer.complete();

                  // Редирект после успешного логина
                  const target = this.consumeRedirect();
                  if (target && target !== '/user-login') {
                    this.router.navigateByUrl(target);
                  } else {
                    this.router.navigateByUrl('/home');
                  }
                }
              });
          } catch (error) {
            observer.error(error);
          }
        })
        .catch((error) => {
          const errorMessage = this.getFirebaseErrorMessage(error.code);
          observer.error(new Error(errorMessage));
        });
    });
  }

  /**
   * Регистрация: создание на бэкенде (который создаст в Firebase), затем вход
   */
  signUp(email: string, password: string, nickname: string): Observable<ApiUser> {
    return this.http
      .post<CreateUserResponse>(`${this.apiUrl}/createUser`, { email, password, nickname })
      .pipe(
        switchMap(() => this.login(email, password))
      );
  }

  logout(shouldRedirect = true): void {
    // Выходим из Firebase
    fAuth.signOut(this.auth)
      .then(() => {
        this.userSubject.next(null);
        localStorage.removeItem(this.storageKey);
        this.logoutSubject.next(true);
        if (shouldRedirect) {
          this.router.navigate(['/user-login']);
        }
      })
      .catch((error) => {
        console.error('Error signing out from Firebase:', error);
        // Даже при ошибке очищаем локальное состояние
        this.userSubject.next(null);
        localStorage.removeItem(this.storageKey);
        this.logoutSubject.next(true);
        if (shouldRedirect) {
          this.router.navigate(['/user-login']);
        }
      });
  }

  /**
   * Отправка письма для восстановления пароля через backend
   */
  sendPasswordResetEmail(email: string): Observable<string> {
    return this.http
      .post<ForgotPasswordResponse>(`${this.apiUrl}/forgotPassword`, { email })
      .pipe(
        map((response) => response.message || "Password reset email sent successfully"),
        catchError((error) => {
          const errorMessage =
            error.error?.message ||
            error.message ||
            "Failed to send password reset email. Please try again later.";

          return throwError(() => new Error(errorMessage));
        })
      );
  }

  /**
   * Обновление профиля пользователя
   */
  updateProfile(updates: { nickname?: string, iconId?: number, theme?: string }): Observable<ApiUser> {
    const currentUser = this.currentUser;
    const firebaseUser = this.auth.currentUser;

    if (!currentUser || !firebaseUser) {
      return throwError(() => new Error("User not authenticated"));
    }

    return new Observable((observer) => {
      this.getIdToken()
        .then((idToken) => {
          this.http
            .post<{ message: string, user: ApiUser }>(`${this.apiUrl}/updateUserProfile`, {
              uid: firebaseUser.uid,
              idToken,
              ...updates
            })
            .subscribe({
              next: (response) => {
                const updatedUser = response.user;
                this.userSubject.next(updatedUser);
                localStorage.setItem(this.storageKey, JSON.stringify(updatedUser));
                observer.next(updatedUser);
                observer.complete();
              },
              error: (error) => {
                const errorMessage = error.error?.message || "Failed to update profile";
                observer.error(new Error(errorMessage));
              }
            });
        })
        .catch((error) => {
          observer.error(new Error("Failed to get authentication token"));
        });
    });
  }

  /**
   * Обновление языка пользователя (с Firebase токеном)
   */
  updateLastLanguageId(languageId: number): Observable<void> {
    const currentUser = this.currentUser;
    const firebaseUser = this.auth.currentUser;

    if (!currentUser || !firebaseUser) {
      return throwError(() => new Error("User not authenticated"));
    }

    return new Observable((observer) => {
      this.getIdToken()
        .then((idToken) => {
          this.http
            .post<void>(`${this.apiUrl}/updateUserLastLanguageId`, {
              uid: firebaseUser.uid,
              idToken,
              languageId
            })
            .subscribe({
              next: () => {
                // Обновляем локальный пользователь
                const updatedUser = { ...currentUser, lastLangId: languageId };
                this.userSubject.next(updatedUser);
                localStorage.setItem(this.storageKey, JSON.stringify(updatedUser));
                observer.next();
                observer.complete();
              },
              error: (error) => {
                const errorMessage = error.error?.message || "Failed to update language";
                observer.error(new Error(errorMessage));
              }
            });
        })
        .catch((error) => {
          observer.error(new Error("Failed to get authentication token"));
        });
    });
  }

  private getFirebaseErrorMessage(errorCode: string): string {
    const errorMessages: Record<string, string> = {
      'auth/invalid-login-credentials': 'Email/Password is incorrect',
      'auth/invalid-credential': 'Email/Password is incorrect',
      'auth/invalid-email': 'Invalid Email',
      'auth/missing-password': 'Invalid Password',
      'auth/user-not-found': 'User not found',
      'auth/wrong-password': 'Incorrect password',
      'auth/email-already-in-use': 'Email already in use',
      'auth/weak-password': 'Password is too weak',
      'auth/network-request-failed': 'Network error. Please check your connection',
      'auth/too-many-requests': 'Too many requests. Please try again later'
    };

    return errorMessages[errorCode] || 'An error occurred during authentication';
  }
}