import { UserAuthService } from 'src/app/service/user-auth.service';
import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdminPage } from './admin.page';

describe('AdminPage', () => {
  let component: AdminPage;
  let fixture: ComponentFixture<AdminPage>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      providers: [...editorTestProviders(), { provide: UserAuthService, useValue: { currentUserComplete: null } }],
      imports: [AdminPage],
    }).compileComponents();

    fixture = TestBed.createComponent(AdminPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

