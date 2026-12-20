import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { connLink } from "src/global";
import { SubLevelComplete } from "node/src/types";

interface GetSubLevelsResponse {
  subLevels: SubLevelComplete[];
}

@Injectable({
  providedIn: 'root'
})
export class SubLevelService {
  constructor(private http: HttpClient) {}

  /**
   * Получить подуровни для уровня
   * @param levelId ID уровня
   * @param userId ID пользователя (опционально)
   * @param langId ID языка (опционально, будет использован язык пользователя если не указан)
   */
  getSubLevels(levelId: number, userId?: number, langId?: number): Observable<SubLevelComplete[]> {
    const body: any = { levelId };
    if (userId) body.userId = userId;
    if (langId) body.langId = langId;

    return this.http.post<GetSubLevelsResponse>(
      `${connLink}/getSubLevels`,
      body
    ).pipe(
      map(response => response.subLevels || [])
    );
  }
}

