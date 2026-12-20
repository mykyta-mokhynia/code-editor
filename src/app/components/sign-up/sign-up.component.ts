import { Component, OnInit, Output, EventEmitter } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { UserService } from 'src/app/services/api/user/user.service';
import { PageState } from 'src/app/models/page-state.enum';

@Component({
  selector: 'sign-up',
  templateUrl: './sign-up.component.html',
  styleUrls: ['./sign-up.component.scss'],
  standalone: true,
  imports: [FormsModule, CommonModule]
})
export class SignUpComponent implements OnInit {

  nickname: string = "";
  email:string = "";
  password:string = "";
  passwordRepeat:string = "";

  @Output() stateChange = new EventEmitter<PageState>();

  constructor(private userService: UserService) { }

  ngOnInit() {
  }

  createUser(){
    let isValid = this.isValidEmail(this.email);
    if (isValid == false){
      alert("Invalid email");
      return;
    }

    if (this.password.length < 8){
      alert("password must be at least 8 characters!");
      return;
    }

    if (this.password != this.passwordRepeat){
      alert("passwords are not match!");
      return;
    }

    // Создание пользователя через новый UserService
    this.userService.signUp(this.email, this.password, this.nickname).subscribe({
      next: (user) => {
        // Успешная регистрация и вход - редирект произойдет автоматически через UserService
        console.log("Sign up successful:", user);
      },
      error: (error) => {
        console.error("Sign up failed:", error);
        alert(error.message || "Sign up failed. Please try again.");
      }
    });
  }

  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  goToSignIn(event: Event) {
    event.preventDefault();
    this.stateChange.emit(PageState.SIGNIN);
  }
  

  
}
