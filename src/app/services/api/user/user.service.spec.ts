import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { UserService } from './user.service';

describe('UserService', () => {
  it('only shows the initial loading indicator once', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    spyOn<any>(UserService.prototype, 'initializeFirebaseAuth');
    spyOn<any>(UserService.prototype, 'restoreSession');
    const service = TestBed.inject(UserService);
    const states: boolean[] = [];
    const subscription = service.isLoadingCourses$.subscribe(value => states.push(value));
    service.setLoadingCourses(true);
    service.setLoadingCourses(false);
    service.setLoadingCourses(true);
    subscription.unsubscribe();
    expect(states).toEqual([false, true, false]);
  });
});
