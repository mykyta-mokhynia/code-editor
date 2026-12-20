import { CommonModule } from '@angular/common';
import { Component, Inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

export type ValidationProblem = {
  type: 'section' | 'level' | 'sublevel';
  sectionTitle: string;
  levelTitle?: string;
  subLevelTitle?: string;
  issues: string[];
};

@Component({
  selector: 'validation-problems-dialog',
  templateUrl: './validation-problems-dialog.component.html',
  styleUrls: ['./validation-problems-dialog.component.scss'],
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule]
})
export class ValidationProblemsDialogComponent {
  constructor(
    public dialogRef: MatDialogRef<ValidationProblemsDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { problems: ValidationProblem[] }
  ) {}

  onConfirm(): void {
    this.dialogRef.close(true);
  }

  onCancel(): void {
    this.dialogRef.close(false);
  }

  getSectionProblems(): ValidationProblem[] {
    return this.data.problems.filter(p => p.type === 'section');
  }

  getLevelProblems(): ValidationProblem[] {
    return this.data.problems.filter(p => p.type === 'level');
  }

  getSubLevelProblems(): ValidationProblem[] {
    return this.data.problems.filter(p => p.type === 'sublevel');
  }

  formatIssue(issue: string): string {
    // Сохраняем информацию о языке для сообщений
    return issue
      .replace(/^Missing (.+?) content$/i, (match, langName) => `missing content on ${langName}`)
      .replace(/^Missing (.+?) translation$/i, (match, langName) => `missing translation on ${langName}`)
      .replace(/^Missing code workspace for (.+?)$/i, (match, langName) => `missing code workspace on ${langName}`)
      .replace(/^Missing code workspace \(required when task exists\)$/i, 'missing code workspace (required when task exists)')
      .replace(/^Task exists but missing for: (.+)$/i, (match, langs) => `missing task on ${langs}`)
      .replace(/^No sub-levels found \(level must have at least one sub-level\)$/i, 'no sub-levels found (level must have at least one sub-level)')
      .replace(/^(.+?): missing (.+?)$/i, (match, subLevel, issueText) => {
        return `missing ${issueText}`;
      });
  }
}

