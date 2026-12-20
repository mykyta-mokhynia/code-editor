import { Injectable } from "@angular/core";
import {
  ActivatedRouteSnapshot,
  CanActivate,
  CanLoad,
  Route,
  Router,
  RouterStateSnapshot,
  UrlSegment
} from "@angular/router";
import { UserService } from "../services/api/user/user.service";

@Injectable({
  providedIn: "root"
})
export class AuthGuard implements CanActivate, CanLoad {
  constructor(private userService: UserService, private router: Router) {}

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    return this.evaluate(state.url);
  }

  canLoad(route: Route, segments: UrlSegment[]): boolean {
    const url = "/" + segments.map((segment) => segment.path).join("/");
    return this.evaluate(url);
  }

  private evaluate(url: string): boolean {
    // Если проверка еще не завершена, блокируем доступ
    // Loading component покажет состояние загрузки, а UserService выполнит редирект после завершения
    if (!this.userService.didLoginCheck) {
      // Сохраняем URL для редиректа после проверки
      this.userService.rememberRedirect(url);
      // Не редиректим сразу - пусть показывается loading
      return false;
    }

    if (this.userService.isAuthenticated) {
      return true;
    }

    this.userService.rememberRedirect(url);
    this.router.navigate(["/user-login"]);
    return false;
  }
}

