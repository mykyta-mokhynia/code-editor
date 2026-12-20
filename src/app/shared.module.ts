import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MaterialModule } from './material.module';
import { IonicModule } from '@ionic/angular';
@NgModule({
  
  exports: [
    FormsModule,
    MaterialModule,
    IonicModule
  ],
  declarations: []

})
export class SharedModule {}
