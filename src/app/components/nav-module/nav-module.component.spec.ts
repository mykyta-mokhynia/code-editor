import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';

import { NavModuleComponent } from './nav-module.component';

describe('NavModuleComponent', () => {
  let component: NavModuleComponent;
  let fixture: ComponentFixture<NavModuleComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      providers: editorTestProviders(),
      imports: [NavModuleComponent, IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(NavModuleComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
