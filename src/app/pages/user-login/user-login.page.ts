import { HttpClient } from '@angular/common/http';
import { Component, OnInit, OnDestroy } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Router } from '@angular/router';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';
import { UserService } from 'src/app/services/api/user/user.service';
import { connLink, presentSnackBar } from 'src/global';
import { PageState } from 'src/app/models/page-state.enum';
import { Subscription } from 'rxjs';
import { filter, take } from 'rxjs/operators';

@Component({
  selector: 'app-user-login',
  templateUrl: './user-login.page.html',
  styleUrls: ['./user-login.page.scss'],
  standalone: false,
})

export class UserLoginPage implements OnInit, OnDestroy {
  public PageState = PageState;

  //Current component state
  currentPageState:PageState = PageState.SIGNIN;
  
  private authCheckSubscription?: Subscription;

  constructor(
    private userService: UserService, 
    private http: HttpClient, 
    private matSnackBar: MatSnackBar,
    private router: Router
  ) { }

  ngOnInit(): void {
    // Проверяем, не залогинен ли уже пользователь
    // Сначала проверяем, если пользователь уже загружен
    if (this.userService.currentUser) {
      // Если проверка завершена, редиректим сразу
      if (this.userService.didLoginCheck) {
        this.router.navigate(['/home']);
        return;
      }
      
      // Если проверка еще не завершена, ждем завершения
      const checkInterval = setInterval(() => {
        if (this.userService.didLoginCheck && this.userService.currentUser) {
          clearInterval(checkInterval);
          this.router.navigate(['/home']);
        }
      }, 100);
      
      // Очищаем интервал через 5 секунд
      setTimeout(() => clearInterval(checkInterval), 5000);
    }
    
    // Подписываемся на изменения пользователя после завершения проверки
    this.authCheckSubscription = this.userService.user$
      .pipe(
        filter(() => this.userService.didLoginCheck),
        take(1)
      )
      .subscribe(user => {
        if (user) {
          // Пользователь залогинен - редиректим на home
          this.router.navigate(['/home']);
        }
      });
  }

  ngOnDestroy(): void {
    this.authCheckSubscription?.unsubscribe();
  }

  //Changes loaded component
  changeState(newState:PageState){
    this.currentPageState = newState;
  }

  testConnection(){
    this.http.post(connLink + "/testConnection", { }).subscribe(
      (response:any) => {
          
      },
      (response) => {
          let failedResponse = response.error;
          if (failedResponse.apiErrorCode){
              presentSnackBar(failedResponse.apiErrorCode,SnackBarColor.DANGER,this.matSnackBar);
          }
          

    })
  }

}
