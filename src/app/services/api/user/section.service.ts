import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { connLink } from "src/global";
import { SectionComplete } from "node/src/types";

interface GetSectionCompleteResponse {
  sections: SectionComplete[];
}

@Injectable({
  providedIn: 'root'
})
export class SectionService {
  constructor(private http: HttpClient) {}

  /**
   * Получить секции курса с уровнями
   * @param userId ID пользователя
   * @param courseId ID курса
   * @param langId ID языка
   */
  getSectionComplete(userId: number, courseId: number, langId: number): Observable<SectionComplete[]> {
    return this.http.post<GetSectionCompleteResponse>(
      `${connLink}/getSectionComplete`,
      { userId, courseId, langId }
    ).pipe(
      map(response => response.sections || [])
    );
  }

  /**
   * Получает полную структуру курса со всеми переводами для админ-редактора
   * Загружает все sectionLangs, levelLangs, subLevelLangs и subLevelTasks одним запросом
   */
  getCourseStructureComplete(courseId: number): Observable<SectionComplete[]> {
    return this.http.post<GetSectionCompleteResponse>(
      `${connLink}/getCourseStructureComplete`,
      { courseId }
    ).pipe(
      map(response => response.sections || [])
    );
  }
}

