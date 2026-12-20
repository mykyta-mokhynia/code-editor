import { Component, Output, EventEmitter } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { UserService } from 'src/app/services/api/user/user.service';
import { PageState } from 'src/app/models/page-state.enum';

@Component({
  selector: 'forgot-password',
  templateUrl: './forgot-password.component.html',
  styleUrls: ['./forgot-password.component.scss'],
  standalone: true,
  imports: [FormsModule, CommonModule]
})
export class ForgotPasswordComponent {

  email: string = "";
  isSubmitting = false;
  successMessage = "";
  errorMessage = "";

  @Output() stateChange = new EventEmitter<PageState>();

  constructor(private userService: UserService) { }

  changeUser(): void {
    const normalizedEmail = this.email.trim();

    this.successMessage = "";
    this.errorMessage = "";

    if (!normalizedEmail || !this.isValidEmail(normalizedEmail)) {
      this.errorMessage = "Please enter a valid email address.";
      return;
    }

    this.isSubmitting = true;

    this.userService.sendPasswordResetEmail(normalizedEmail).subscribe({
      next: (message) => {
        this.isSubmitting = false;
        this.successMessage = message || "Password reset email sent successfully!";
        this.errorMessage = "";
        this.email = "";
      },
      error: (error) => {
        this.isSubmitting = false;
        console.error("Password reset failed:", error);
        this.errorMessage = error.message || "Failed to send password reset email. Please try again.";
      }
    });
  }

  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  goBack(event: Event) {
    event.preventDefault();
    this.stateChange.emit(PageState.SIGNIN);
  }

}
