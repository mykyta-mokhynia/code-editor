import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { CourseEditorData, LevelEditorData, SubLevelEditorData } from '../course-editor.component';
import { SubLevelEditorComponent } from '../sublevel-editor/sublevel-editor.component';
import { DialogAlertConfirmComponent } from '../../dialog-alert-confirm/dialog-alert-confirm.component';

interface CodingLanguageOption {
  id: number;
  label: string;
  description: string;
}

@Component({
  selector: 'course-content-editor',
  templateUrl: './course-content-editor.component.html',
  styleUrls: ['./course-content-editor.component.scss'],
  standalone: true,
  imports: [CommonModule, SubLevelEditorComponent]
})
export class CourseContentEditorComponent {
  @Input() courseData!: CourseEditorData;
  @Input() selectedLanguages: number[] = [1];
  @Output() complete = new EventEmitter<void>();
  @Output() back = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  selectedLevelIndex: number | null = null;
  showSubLevelEditor = false;
  editingSubLevelIndex: number | null = null;
  editingSubLevel: SubLevelEditorData | null = null;

  codingLanguageOptions: CodingLanguageOption[] = [
    { id: 1, label: 'HTML', description: 'Structure of the page' },
    { id: 2, label: 'CSS', description: 'Styles and layout' },
    { id: 3, label: 'JavaScript', description: 'Interactivity and logic' }
  ];

  constructor(private dialog: MatDialog) {}

  onBack(): void {
    if (this.showSubLevelEditor) {
      this.closeSubLevelEditor();
    } else {
      this.back.emit();
    }
  }

  onComplete(): void {
    this.complete.emit();
  }

  onCancel(): void {
    this.cancel.emit();
  }

  selectLevel(index: number): void {
    this.selectedLevelIndex = index;
  }

  get selectedLevel(): LevelEditorData | null {
    if (this.selectedLevelIndex === null) return null;
    return this.courseData.levels[this.selectedLevelIndex];
  }

  get subLevels(): SubLevelEditorData[] {
    if (!this.selectedLevel || !this.selectedLevel.subLevels) {
      return [];
    }
    return this.selectedLevel.subLevels.sort((a, b) => a.orderNum - b.orderNum);
  }

  openAddSubLevel(): void {
    this.editingSubLevelIndex = null;
    this.editingSubLevel = {
      orderNum: this.getNextSubLevelOrder(),
      subLevelLangs: this.selectedLanguages.map(langId => ({
        langId,
        title: '',
        content: '',
        task: ''
      })),
      codingLangIds: [],
      hasCodeEditor: false,
      codeEditorData: null
    };
    this.showSubLevelEditor = true;
  }

  openEditSubLevel(index: number): void {
    this.editingSubLevelIndex = index;
    const clone = JSON.parse(JSON.stringify(this.subLevels[index])) as SubLevelEditorData;
    clone.codingLangIds = clone.codingLangIds ?? [];
    clone.hasCodeEditor = clone.hasCodeEditor ?? false;
    this.editingSubLevel = clone;
    this.showSubLevelEditor = true;
  }

  closeSubLevelEditor(): void {
    this.showSubLevelEditor = false;
    this.editingSubLevel = null;
    this.editingSubLevelIndex = null;
  }

  saveSubLevel(subLevel: SubLevelEditorData): void {
    if (!this.selectedLevel) return;

    if (!this.selectedLevel.subLevels) {
      this.selectedLevel.subLevels = [];
    }

    subLevel.codingLangIds = subLevel.codingLangIds ?? [];

    if (this.editingSubLevelIndex !== null) {
      this.selectedLevel.subLevels[this.editingSubLevelIndex] = subLevel;
    } else {
      this.selectedLevel.subLevels.push(subLevel);
    }

    this.closeSubLevelEditor();
  }

  deleteSubLevel(index: number): void {
    if (!this.selectedLevel || !this.selectedLevel.subLevels) return;

    const dialogRef = this.dialog.open(DialogAlertConfirmComponent, {
      width: 'min(460px, 92vw)',
      panelClass: 'custom-dialog-container',
      data: {
        title: 'Delete sub-level',
        message: 'Are you sure you want to delete this sub-level?',
        confirmText: 'Delete',
        cancelText: 'Cancel',
        showCancel: true,
        confirmColor: 'warn'
      }
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (!confirmed) {
        return;
      }
      this.selectedLevel.subLevels.splice(index, 1);
      this.reorderSubLevels();
    });
  }

  moveSubLevel(index: number, direction: 'up' | 'down'): void {
    if (!this.selectedLevel || !this.selectedLevel.subLevels) return;
    
    const subLevels = this.selectedLevel.subLevels;
    if (direction === 'up' && index > 0) {
      [subLevels[index].orderNum, subLevels[index - 1].orderNum] = 
      [subLevels[index - 1].orderNum, subLevels[index].orderNum];
    } else if (direction === 'down' && index < subLevels.length - 1) {
      [subLevels[index].orderNum, subLevels[index + 1].orderNum] = 
      [subLevels[index + 1].orderNum, subLevels[index].orderNum];
    }
  }

  reorderSubLevels(): void {
    if (!this.selectedLevel || !this.selectedLevel.subLevels) return;
    this.selectedLevel.subLevels.forEach((sl, idx) => sl.orderNum = idx + 1);
  }

  getNextSubLevelOrder(): number {
    if (!this.selectedLevel || !this.selectedLevel.subLevels || this.selectedLevel.subLevels.length === 0) {
      return 1;
    }
    return Math.max(...this.selectedLevel.subLevels.map(sl => sl.orderNum)) + 1;
  }

  getUniqueSections(): string[] {
    const sections = this.courseData.levels
      .map(l => l.levelLangs.find(lang => lang.langId === 1)?.section || '')
      .filter(s => s.trim());
    return [...new Set(sections)];
  }

  getLanguageName(langId: number): string {
    const languages: { [key: number]: string } = {
      1: 'English',
      2: 'French'
    };
    return languages[langId] || 'Unknown';
  }

  getLevelSectionName(level: LevelEditorData): string {
    return level.levelLangs.find(lang => lang.langId === 1)?.section || 'Unnamed';
  }

  getSubLevelContentPreview(subLevel: SubLevelEditorData): string {
    const content = subLevel.subLevelLangs.find(lang => lang.langId === 1)?.content || '';
    const text = content.replace(/<[^>]*>/g, '');
    return text.substring(0, 100) + (text.length > 100 ? '...' : '');
  }

  getSubLevelCodingSummary(subLevel: SubLevelEditorData): string {
    if (!subLevel.hasCodeEditor || !subLevel.codingLangIds?.length) {
      return 'Content only';
    }
    return subLevel.codingLangIds
      .map(id => this.codingLanguageOptions.find(opt => opt.id === id)?.label || 'Unknown')
      .join(', ');
  }

  getTotalSubLevelsCount(): number {
    return this.courseData.levels.reduce((acc, l) => acc + (l.subLevels?.length || 0), 0);
  }
}
