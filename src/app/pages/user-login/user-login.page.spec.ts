import { UserLoginPageModule } from './user-login.module';
import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UserLoginPage } from './user-login.page';

describe('UserLoginPage', () => {
  let component: UserLoginPage;
  let fixture: ComponentFixture<UserLoginPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [UserLoginPageModule],
      providers: editorTestProviders()
    });
    fixture = TestBed.createComponent(UserLoginPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
