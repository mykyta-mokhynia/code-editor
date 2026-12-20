import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LoadingPage } from './loading.page';

describe('LoadingPage', () => {
  let component: LoadingPage;
  let fixture: ComponentFixture<LoadingPage>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: editorTestProviders(),
    });
    fixture = TestBed.createComponent(LoadingPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
