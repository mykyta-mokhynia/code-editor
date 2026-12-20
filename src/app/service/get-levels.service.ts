import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { CourseSectionComplete } from 'node/src/models/business/course/course_section_complete';

@Injectable({
  providedIn: 'root'
})
export class GetLevelsService {
  constructor(private http: HttpClient) {}

  getCourseSections(userId: number, courseId: number, langId: number): Observable<CourseSectionComplete[]> {
    const url = '/getLevelComplete';
    return this.http.post<{ sections: CourseSectionComplete[] }>(url, { userId, courseId, langId })
      .pipe(map(response => response.sections ?? []));
  }
}
