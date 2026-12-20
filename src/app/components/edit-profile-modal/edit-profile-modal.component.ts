import { Component, Inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { ApiUser, UserService } from 'src/app/services/api/user/user.service';
import { ThemeService } from 'src/app/services/theme.service';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { InitialsAvatarComponent } from '../initials-avatar/initials-avatar.component';

@Component({
    selector: 'app-edit-profile-modal',
    standalone: true,
    imports: [CommonModule, FormsModule, ReactiveFormsModule, MatDialogModule, InitialsAvatarComponent],
    templateUrl: './edit-profile-modal.component.html',
    styleUrls: ['./edit-profile-modal.component.scss']
})
export class EditProfileModalComponent implements OnInit {
    profileForm: FormGroup;
    selectedLanguageId: number;
    isLoading = false;
    isSaving = false;
    isSendingResetEmail = false;
    error: string | null = null;
    resetEmailStatus: string | null = null;
    resetEmailError: string | null = null;
    lastSavedAt: Date | null = null;

    private autoSaveSubject = new Subject<{ nickname?: string, languageId?: number }>();

    readonly languages = [
        { id: 1, name: 'English', icon: '🇺🇸' },
        { id: 2, name: 'Français', icon: '🇫🇷' }
    ];

    constructor(
        private fb: FormBuilder,
        private userService: UserService,
        private themeService: ThemeService,
        public dialogRef: MatDialogRef<EditProfileModalComponent>,
        @Inject(MAT_DIALOG_DATA) public data: { user: ApiUser }
    ) {
        this.selectedLanguageId = data.user.lastLangId || 1;
        this.profileForm = this.fb.group({
            nickname: [data.user.nickname, [Validators.required, Validators.minLength(3), Validators.maxLength(20)]]
        });

        this.setupAutoSave();
    }

    ngOnInit(): void {
        this.profileForm.get('nickname')?.valueChanges.pipe(
            debounceTime(1000),
            distinctUntilChanged()
        ).subscribe(nickname => {
            if (this.profileForm.get('nickname')?.valid) {
                this.saveChanges({ nickname });
            }
        });
    }

    private setupAutoSave(): void {
        this.autoSaveSubject.pipe(
            debounceTime(500)
        ).subscribe(updates => {
            this.saveChanges(updates);
        });
    }

    selectLanguage(id: number): void {
        if (this.selectedLanguageId === id) return;
        this.selectedLanguageId = id;
        this.saveChanges({ languageId: id });
    }

    get avatarDisplayName(): string {
        return this.profileForm.get('nickname')?.value || this.data.user.nickname || '';
    }

    private saveChanges(updates: { nickname?: string, languageId?: number }): void {
        this.isSaving = true;
        this.error = null;

        const profileUpdates: any = {};
        if (updates.nickname !== undefined) profileUpdates.nickname = updates.nickname;

        if (Object.keys(profileUpdates).length > 0) {
            this.userService.updateProfile(profileUpdates).subscribe({
                next: () => this.handleSuccess(),
                error: (err) => this.handleError(err)
            });
        }

        if (updates.languageId !== undefined) {
            this.userService.updateLastLanguageId(updates.languageId).subscribe({
                next: () => this.handleSuccess(),
                error: (err) => this.handleError(err)
            });
        }
    }

    private handleSuccess(): void {
        this.isSaving = false;
        this.lastSavedAt = new Date();
    }

    private handleError(err: any): void {
        this.isSaving = false;
        this.error = err.message || 'Auto-save failed';
    }

    onCancel(): void {
        this.dialogRef.close();
    }

    sendResetEmail(): void {
        if (!this.data.user.email) return;

        this.isSendingResetEmail = true;
        this.resetEmailStatus = null;
        this.resetEmailError = null;

        this.userService.sendPasswordResetEmail(this.data.user.email.trim()).subscribe({
            next: () => {
                this.isSendingResetEmail = false;
                this.resetEmailStatus = 'Reset link sent. Check your inbox and spam folder.';
            },
            error: (err) => {
                this.isSendingResetEmail = false;
                this.resetEmailError = err.message || 'Failed to send reset link. Please try again.';
            }
        });
    }
}
