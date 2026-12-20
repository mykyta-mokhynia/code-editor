import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { SharedModule } from 'src/app/shared.module';

export interface DialogAlertConfirmData {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  showCancel?: boolean;
  confirmColor?: 'primary' | 'accent' | 'warn';
}

@Component({
  selector: 'dialog-alert-confirm',
  templateUrl: './dialog-alert-confirm.component.html',
  styleUrls: ['./dialog-alert-confirm.component.scss'],
  imports: [CommonModule, SharedModule],
  standalone: true
})
export class DialogAlertConfirmComponent implements OnInit {

  title:string = "";
  message:string = "";
  confirmText: string = 'OK';
  cancelText: string = 'Cancel';
  showCancel: boolean = true;
  confirmColor: 'primary' | 'accent' | 'warn' = 'warn';

  constructor(
    @Inject(MAT_DIALOG_DATA) private data: DialogAlertConfirmData,
    private dialogRef: MatDialogRef<DialogAlertConfirmComponent, boolean>
  ) {
    this.title = data.title;
    this.message = data.message;
    this.confirmText = data.confirmText ?? this.confirmText;
    this.cancelText = data.cancelText ?? this.cancelText;
    this.showCancel = data.showCancel ?? this.showCancel;
    this.confirmColor = data.confirmColor ?? this.confirmColor;
  }

  ngOnInit() {}

  onCancel(): void {
    this.dialogRef.close(false);
  }

  onConfirm(): void {
    this.dialogRef.close(true);
  }

}
