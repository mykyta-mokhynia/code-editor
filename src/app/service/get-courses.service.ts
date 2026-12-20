import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { connLink } from '../../global';
import { CourseComplete } from 'node/src/models/business/course/course_complete';

@Injectable({
  providedIn: 'root'
})
export class GetCoursesService {
  constructor(private http: HttpClient) {}

  // Получить все курсы для пользователя с учетом языка
  getCourses(userId: number, userLastLangId: number): Observable<{ courses: CourseComplete[] }> {
    return this.http.post<{ courses: CourseComplete[] }>(
      `${connLink}/getCourseComplete`,
      { userId, userLastLangId }
    );
  }

  // Toggle course favorite status
  toggleFavorite(userId: number, courseId: number, isFavourite: boolean): Observable<any> {
    return this.http.post(`${connLink}/toggleCourseFavorite`, {
      userId,
      courseId,
      isFavourite
    });
  }

  // Update levels complete count
  updateLevelsComplete(userId: number, courseId: number, levelsComplete: number): Observable<any> {
    return this.http.post(`${connLink}/api/user-courses/update-levels-complete`, {
      userId,
      courseId,
      levelsComplete
    });
  }
}
