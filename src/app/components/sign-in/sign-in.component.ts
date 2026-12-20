import { Component, OnInit, Input, Output, EventEmitter } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { UserService } from '../../services/api/user/user.service';
import { PageState } from 'src/app/models/page-state.enum';

@Component({
  selector: 'sign-in',
  templateUrl: './sign-in.component.html',
  styleUrls: ['./sign-in.component.scss'],
  standalone: true,
  imports: [FormsModule, CommonModule] 
})

export class SignInComponent {
  
  email: string = "";
  password: string = "";

  @Output() stateChange = new EventEmitter<PageState>();

  constructor(private userService: UserService) { }

  ngOnInit() {}

  checkUser() {
    let isValid = this.isValidEmail(this.email);
    if (!isValid) {
      alert("Invalid email");
      return;
    }

    if (this.password.length < 8) {
      alert("Password must be at least 8 characters!");
      return;
    }

    this.userService.login(this.email, this.password).subscribe({
      next: (user) => {
        // Успешный вход - редирект произойдет автоматически через UserService
        console.log("Login successful:", user);
      },
      error: (error) => {
        console.error("Login failed:", error);
        alert(error.message || "Login failed. Please try again.");
      }
    });
  }

  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  forgotPassword(event: Event) {
    event.preventDefault();
    this.stateChange.emit(PageState.FORGOTPASSWORD);
  }

  goToSignUp(event: Event) {
    event.preventDefault();
    this.stateChange.emit(PageState.SIGNUP);
  }

}
