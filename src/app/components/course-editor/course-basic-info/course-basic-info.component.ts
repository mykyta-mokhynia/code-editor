import { Component, Input, Output, EventEmitter, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { CourseEditorData, CourseLangData } from '../course-editor.component';
import { ImportSubLevelDialogComponent, ImportOption } from '../import-sublevel-dialog/import-sublevel-dialog.component';
import { connLink, presentSnackBar } from 'src/global';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';

@Component({
  selector: 'course-basic-info',
  templateUrl: './course-basic-info.component.html',
  styleUrls: ['./course-basic-info.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule]
})
export class CourseBasicInfoComponent implements OnInit {
  @Input() initialData?: Partial<CourseEditorData>;
  @Output() next = new EventEmitter<Partial<CourseEditorData>>();
  @Output() cancel = new EventEmitter<void>();

  formData = {
    coverImage: '',
    difficulty: 1,
    courseLangs: [] as CourseLangData[]
  };

  currentLangTab: number = 1; // Текущая активная вкладка языка
  showAddLangMenu: boolean = false; // Показывать меню добавления языка

  constructor(
    private http: HttpClient,
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {}

  languages = [
    { id: 1, name: 'English', flag: '🇬🇧' },
    { id: 2, name: 'French', flag: '🇫🇷' }
  ];

  difficultyLevels = [
    { value: 1, label: 'Beginner', stars: 1 },
    { value: 2, label: 'Intermediate', stars: 2 },
    { value: 3, label: 'Advanced', stars: 3 },
    { value: 4, label: 'Expert', stars: 4 },
    { value: 5, label: 'Master', stars: 5 }
  ];

  ngOnInit(): void {
    if (this.initialData) {
      this.formData = {
        coverImage: this.initialData.coverImage || '',
        difficulty: this.initialData.difficulty || 1,
        courseLangs: this.initialData.courseLangs ? JSON.parse(JSON.stringify(this.initialData.courseLangs)) : []
      };
    }
    
    // Если нет переводов, добавляем хотя бы английский язык по умолчанию
    if (this.formData.courseLangs.length === 0) {
      this.addLanguage(1); // Английский по умолчанию
    }
  }

  getDifficultyStars(count: number): number[] {
    return Array(count).fill(0);
  }

  switchLanguageTab(langId: number): void {
    this.currentLangTab = langId;
  }

  getCurrentLangData(): CourseLangData | undefined {
    return this.formData.courseLangs.find(lang => lang.langId === this.currentLangTab);
  }

  updateCurrentLangData(field: 'title' | 'description', value: string): void {
    const langData = this.getCurrentLangData();
    if (langData) {
      langData[field] = value;
    }
  }

  addLanguage(langId: number): void {
    if (!this.hasLanguage(langId)) {
      this.formData.courseLangs.push({
        langId: langId,
        title: '',
        description: ''
      });
      this.currentLangTab = langId;
    }
  }

  removeLanguage(langId: number): void {
    if (this.formData.courseLangs.length > 1) {
      this.formData.courseLangs = this.formData.courseLangs.filter(lang => lang.langId !== langId);
      if (this.currentLangTab === langId) {
        this.currentLangTab = this.formData.courseLangs[0].langId;
      }
    } else {
      this.showInfoDialog('Validation', 'At least one language is required.');
    }
  }

  hasLanguage(langId: number): boolean {
    return this.formData.courseLangs.some(lang => lang.langId === langId);
  }

  getLanguageName(langId: number): string {
    return this.languages.find(l => l.id === langId)?.name || 'Unknown';
  }

  getLanguageFlag(langId: number): string {
    return this.languages.find(l => l.id === langId)?.flag || '';
  }

  onNext(): void {
    if (this.isValid()) {
      this.next.emit(this.formData);
    }
  }

  onCancel(): void {
    this.cancel.emit();
  }

  isValid(): boolean {
    return this.formData.courseLangs.length > 0 && 
           this.formData.courseLangs.every(lang => 
             lang.title.trim().length > 0 && 
             lang.description.trim().length > 0
           );
  }

  getAvailableLanguages(): typeof this.languages {
    return this.languages.filter(lang => !this.hasLanguage(lang.id));
  }

  getEnglishLanguage(): CourseLangData | undefined {
    return this.formData.courseLangs.find(lang => lang.langId === 1);
  }

  canImportFromEnglish(): boolean {
    const currentLang = this.getCurrentLangData();
    const englishLang = this.getEnglishLanguage();
    return currentLang !== undefined && 
           currentLang.langId !== 1 && 
           englishLang !== undefined &&
           (englishLang.title?.trim().length > 0 || englishLang.description?.trim().length > 0);
  }

  importFromEnglish(): void {
    if (!this.canImportFromEnglish()) {
      return;
    }

    const currentLang = this.getCurrentLangData();
    if (!currentLang) {
      return;
    }

    const dialogRef = this.dialog.open(ImportSubLevelDialogComponent, {
      width: '520px',
      maxWidth: '96vw',
      maxHeight: '90dvh',
      panelClass: ['custom-dialog-container', 'import-dialog-panel'],
      data: {
        subLevelId: 0,
        sourceLangId: 1,
        targetLangId: currentLang.langId
      }
    });

    dialogRef.afterClosed().subscribe((option: ImportOption | null) => {
      if (option === 'ai-translate') {
        this.importWithAITranslation();
      } else if (option === 'manual-import') {
        this.importManually();
      }
    });
  }

  private importWithAITranslation(): void {
    const currentLang = this.getCurrentLangData();
    const englishLang = this.getEnglishLanguage();
    
    if (!currentLang || !englishLang) {
      return;
    }

    this.http.post(`${connLink}/api/ai-translate/course-text`, {
      title: englishLang.title || '',
      description: englishLang.description || '',
      sourceLangId: 1, // English
      targetLangId: currentLang.langId
    }).subscribe({
      next: (response: any) => {
        if (response.success) {
          currentLang.title = response.data.title || '';
          currentLang.description = response.data.description || '';
        } else {
          this.showInfoDialog('Translation', 'AI translation failed. Please try again.');
        }
      },
      error: (error) => {
        console.error('AI translation error:', error);
        let errorMessage = 'Error during AI translation';
        if (error.error?.message) {
          errorMessage = error.error.message;
        } else if (error.message) {
          errorMessage = error.message;
        }
        this.showInfoDialog('Translation error', errorMessage);
      }
    });
  }

  private importManually(): void {
    const currentLang = this.getCurrentLangData();
    const englishLang = this.getEnglishLanguage();
    
    if (!currentLang || !englishLang) {
      return;
    }

    currentLang.title = englishLang.title || '';
    currentLang.description = englishLang.description || '';
  }

  private showInfoDialog(title: string, message: string): void {
    presentSnackBar(`${title}: ${message}`, SnackBarColor.WARNING, this.snackBar, undefined, 3200);
  }
}

