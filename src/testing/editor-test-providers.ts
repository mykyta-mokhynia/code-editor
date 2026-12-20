import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { UserService } from '../app/services/api/user/user.service';

export function editorTestProviders() {
  return [
    provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideNoopAnimations(),
    { provide: MAT_DIALOG_DATA, useValue: {} },
    { provide: MatDialogRef, useValue: { close: jasmine.createSpy('close') } },
    { provide: UserService, useValue: {
      user$: of(null), logout$: of(false), isCheckingAuth$: of(false),
      authState$: of(null), isLoadingCourses$: of(false), setLoadingCourses: () => {}
    } }
  ];
}
