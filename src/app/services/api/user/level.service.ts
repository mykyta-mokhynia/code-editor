import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { connLink } from "src/global";

interface SetLevelCompleteResponse {
  success: boolean;
  data: {
    userLevel: {
      levelId: number;
      userId: number;
      isComplete: boolean;
    };
    userCourse: {
      courseId: number;
      userId: number;
      levelsComplete: number;
    };
  };
}

@Injectable({
  providedIn: 'root'
})
export class LevelService {
  constructor(private http: HttpClient) {}

  /**
   * Установить статус завершения уровня
   * @param userId ID пользователя
   * @param courseId ID курса
   * @param levelId ID уровня
   * @param isComplete Статус завершения
   */
  setLevelComplete(
    userId: number, 
    courseId: number, 
    levelId: number, 
    isComplete: boolean,
    uid: string,
    idToken: string
  ): Observable<SetLevelCompleteResponse> {
    return this.http.post<SetLevelCompleteResponse>(
      `${connLink}/setLevelComplete`,
      { userId, courseId, levelId, isComplete, uid, idToken }
    );
  }
}

