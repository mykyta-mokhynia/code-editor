import { Component, OnInit, Inject } from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-loading',
  templateUrl: './loading.page.html',
  styleUrls: ['./loading.page.scss'],
  standalone: true,
  imports: [CommonModule]
})
export class LoadingPage implements OnInit {
  
  message: string = "LOADING STUFF...";
  
  constructor(@Inject(MAT_DIALOG_DATA) private data: { message?: string }) { 
    if (data?.message) {
      this.message = data.message;
    }
  }

  ngOnInit() {
  }
}
