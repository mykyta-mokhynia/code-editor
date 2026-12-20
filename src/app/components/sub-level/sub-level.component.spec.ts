import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';

import { SubLevelComponent } from './sub-level.component';

describe('SubLevelComponent', () => {
  let component: SubLevelComponent;
  let fixture: ComponentFixture<SubLevelComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      providers: editorTestProviders(),
      imports: [SubLevelComponent, IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(SubLevelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
