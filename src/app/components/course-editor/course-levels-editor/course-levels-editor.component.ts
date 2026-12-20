import { Component, Input, Output, EventEmitter, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { LevelEditorData, LevelLangData } from '../course-editor.component';
import { DialogAlertConfirmComponent } from '../../dialog-alert-confirm/dialog-alert-confirm.component';
import { presentSnackBar } from 'src/global';
import { SnackBarColor } from 'src/app/types/enums/snackbar-color.enum';

interface SectionGroup {
  section: string;  // Название секции (берется из первого языка для группировки)
  levels: LevelEditorData[];
  collapsed: boolean;
}

@Component({
  selector: 'course-levels-editor',
  templateUrl: './course-levels-editor.component.html',
  styleUrls: ['./course-levels-editor.component.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule]
})
export class CourseLevelsEditorComponent implements OnInit {
  @Input() levels: LevelEditorData[] = [];
  @Input() selectedLanguages: number[] = [1]; // Языки, выбранные на первой странице
  @Output() next = new EventEmitter<LevelEditorData[]>();
  @Output() back = new EventEmitter<void>();
  @Output() cancel = new EventEmitter<void>();

  levelsList: LevelEditorData[] = [];
  showAddDialog = false;
  editingIndex: number | null = null;
  currentLangTab: number = 1; // Текущий выбранный язык в диалоге

  newLevel: LevelEditorData = {
    orderNum: 1,
    title: '',
    levelLangs: []
  };

  allLanguages = [
    { id: 1, name: 'English', flag: '🇬🇧' },
    { id: 2, name: 'French', flag: '🇫🇷' }
  ];

  get languages() {
    return this.allLanguages.filter(lang => this.selectedLanguages.includes(lang.id));
  }

  constructor(
    private dialog: MatDialog,
    private snackBar: MatSnackBar
  ) {}

  ngOnInit(): void {
    if (this.levels && this.levels.length > 0) {
      this.levelsList = JSON.parse(JSON.stringify(this.levels));
    }
    this.sortLevels();
  }

  get sectionGroups(): SectionGroup[] {
    const groups: SectionGroup[] = [];
    let currentSection = '';
    let currentGroup: LevelEditorData[] = [];

    for (const lvl of this.levelsList) {
      // Берем название секции из первого языка (обычно английский)
      const section = this.getSectionName(lvl, 1) || 'Unnamed Section';
      if (section !== currentSection) {
        if (currentGroup.length > 0) {
          groups.push({ 
            section: currentSection, 
            levels: currentGroup,
            collapsed: false
          });
        }
        currentSection = section;
        currentGroup = [lvl];
      } else {
        currentGroup.push(lvl);
      }
    }
    
    if (currentGroup.length > 0) {
      groups.push({ 
        section: currentSection, 
        levels: currentGroup,
        collapsed: false
      });
    }
    
    return groups;
  }

  getSectionName(level: LevelEditorData, langId: number): string {
    return level.levelLangs.find(lang => lang.langId === langId)?.section || '';
  }

  sortLevels(): void {
    this.levelsList.sort((a, b) => a.orderNum - b.orderNum);
  }

  openAddDialog(): void {
    this.editingIndex = null;
    this.currentLangTab = this.selectedLanguages[0] || 1;
    
    // Создаем пустые переводы только для выбранных языков
    this.newLevel = {
      orderNum: this.getNextOrderNum(),
      title: `Level ${this.getNextOrderNum()}`,
      levelLangs: this.selectedLanguages.map(langId => ({
        langId,
        section: langId === this.selectedLanguages[0] ? this.getLastSection() : ''
      }))
    };
    this.showAddDialog = true;
  }

  openEditDialog(index: number): void {
    this.editingIndex = index;
    this.currentLangTab = 1;
    this.newLevel = JSON.parse(JSON.stringify(this.levelsList[index]));
    this.showAddDialog = true;
  }

  closeDialog(): void {
    this.showAddDialog = false;
    this.editingIndex = null;
    this.currentLangTab = 1;
    this.newLevel = {
      orderNum: 1,
      title: '',
      levelLangs: []
    };
  }

  saveLevel(): void {
    // Проверяем, что хотя бы один язык заполнен
    const hasValidSection = this.newLevel.levelLangs.some(lang => lang.section.trim());
    if (!hasValidSection) {
      this.showInfoDialog('Validation', 'Please fill section name for at least one language.');
      return;
    }

    if (this.editingIndex !== null) {
      // Редактирование существующего уровня
      if (this.newLevel.title.trim().length === 0) {
        this.newLevel.title = `Level ${this.newLevel.orderNum}`;
      }
      this.levelsList[this.editingIndex] = { ...this.newLevel };
    } else {
      // Добавление нового уровня
      this.levelsList.push({ ...this.newLevel });
    }

    this.sortLevels();
    this.closeDialog();
  }

  deleteLevel(index: number): void {
    const dialogRef = this.dialog.open(DialogAlertConfirmComponent, {
      width: 'min(460px, 92vw)',
      panelClass: 'custom-dialog-container',
      data: {
        title: 'Delete level',
        message: 'Are you sure you want to delete this level?',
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
      this.levelsList.splice(index, 1);
      this.reorderLevels();
    });
  }

  moveLevel(index: number, direction: 'up' | 'down'): void {
    const level = this.levelsList[index];
    if (direction === 'up' && index > 0) {
      this.levelsList[index].orderNum = this.levelsList[index - 1].orderNum;
      this.levelsList[index - 1].orderNum = level.orderNum;
    } else if (direction === 'down' && index < this.levelsList.length - 1) {
      this.levelsList[index].orderNum = this.levelsList[index + 1].orderNum;
      this.levelsList[index + 1].orderNum = level.orderNum;
    }
    this.sortLevels();
  }

  reorderLevels(): void {
    this.levelsList.forEach((level, index) => {
      level.orderNum = index + 1;
    });
  }

  getLastSection(): string {
    if (this.levelsList.length === 0) return 'Introduction';
    const lastLevel = this.levelsList[this.levelsList.length - 1];
    return this.getSectionName(lastLevel, 1) || 'Introduction';
  }

  switchLanguageTab(langId: number): void {
    this.currentLangTab = langId;
  }

  getCurrentLangData(): LevelLangData | undefined {
    return this.newLevel.levelLangs.find(lang => lang.langId === this.currentLangTab);
  }

  getLanguageName(langId: number): string {
    return this.languages.find(l => l.id === langId)?.name || 'Unknown';
  }

  getLanguageFlag(langId: number): string {
    return this.languages.find(l => l.id === langId)?.flag || '';
  }

  getNextOrderNum(): number {
    if (this.levelsList.length === 0) return 1;
    return Math.max(...this.levelsList.map(l => l.orderNum)) + 1;
  }

  toggleSection(group: SectionGroup): void {
    group.collapsed = !group.collapsed;
  }

  onBack(): void {
    this.back.emit();
  }

  onNext(): void {
    if (this.levelsList.length === 0) {
      this.showInfoDialog('Validation', 'Please add at least one level.');
      return;
    }
    this.next.emit(this.levelsList);
  }

  onCancel(): void {
    this.cancel.emit();
  }

  getLevelNumber(group: SectionGroup, level: LevelEditorData): number {
    return group.levels.indexOf(level) + 1;
  }

  private showInfoDialog(title: string, message: string): void {
    presentSnackBar(`${title}: ${message}`, SnackBarColor.WARNING, this.snackBar, undefined, 3200);
  }
}

