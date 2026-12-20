import { Component, Inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { SharedModule } from 'src/app/shared.module';

export interface ImportSubLevelDialogData {
  subLevelId: number;
  sourceLangId: number;
  targetLangId: number;
}

export type ImportOption = 'ai-translate' | 'manual-import';

@Component({
  selector: 'import-sublevel-dialog',
  templateUrl: './import-sublevel-dialog.component.html',
  styleUrls: ['./import-sublevel-dialog.component.scss'],
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, SharedModule]
})
export class ImportSubLevelDialogComponent {
  constructor(
    public dialogRef: MatDialogRef<ImportSubLevelDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: ImportSubLevelDialogData
  ) {}

  selectOption(option: ImportOption): void {
    this.dialogRef.close(option);
  }

  cancel(): void {
    this.dialogRef.close(null);
  }
}

