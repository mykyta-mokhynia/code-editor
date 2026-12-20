import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { connLink } from "src/global";
import { CourseComplete, AdminCourseComplete } from "node/src/types";

interface GetCoursesResponse {
  courses: CourseComplete[];
}

interface GetAdminCoursesResponse {
  courses: AdminCourseComplete[];
}

@Injectable({
  providedIn: 'root'
})
export class CourseService {
  constructor(private http: HttpClient) {}

  getCourses(userId: number, userLastLangId: number): Observable<CourseComplete[]> {
    return this.http.post<GetCoursesResponse>(
        `${connLink}/getCourseComplete`, 
        { userId, userLastLangId }
    ).pipe(
      map(response => response.courses || [])
    );
  }

  toggleFavourite(userId: number, courseId: number, isFavourite: boolean): Observable<any> {
    return this.http.post(`${connLink}/toggleCourseFavorite`, {
      userId,
      courseId,
      isFavourite
    });
  }

  /**
   * Получает все курсы для админ панели (включая неопубликованные)
   * со всеми языками без фильтрации
   * Возвращает AdminCourseComplete (без sections и userCourse)
   */
  getAllCourses(): Observable<AdminCourseComplete[]> {
    return this.http.post<GetAdminCoursesResponse>(
      `${connLink}/getAllCourses`,
      {}
    ).pipe(
      map(response => response.courses || [])
    );
  }

  /**
   * Переключает статус публикации курса
   */
  toggleCoursePublished(courseId: number, isPublished: boolean): Observable<any> {
    return this.http.post(`${connLink}/toggleCoursePublished`, {
      courseId,
      isPublished
    });
  }
}