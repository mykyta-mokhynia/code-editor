import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';

import { DialogAlertConfirmComponent } from './dialog-alert-confirm.component';

describe('DialogAlertConfirmComponent', () => {
  let component: DialogAlertConfirmComponent;
  let fixture: ComponentFixture<DialogAlertConfirmComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      providers: editorTestProviders(),
      imports: [DialogAlertConfirmComponent, IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(DialogAlertConfirmComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
