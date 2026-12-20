import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { connLink } from '../../global';
import { CourseEditorData } from 'src/app/components/course-editor/course-editor.component';

export interface SaveCoursePayload {
  adminId: number;
  courseId?: number;
  courseData: CourseEditorData;
}

export interface SaveCourseResponse {
  courseId: number;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class CreateCourseService {
  constructor(private http: HttpClient) {}

  saveCourse(payload: SaveCoursePayload): Observable<SaveCourseResponse> {
    return this.http.post<SaveCourseResponse>(`${connLink}/api/courses/save`, payload);
  }
}

