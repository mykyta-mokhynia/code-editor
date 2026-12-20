import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { connLink } from 'src/global';

@Injectable({
  providedIn: 'root'
})
export class GetSubLevelsService {

  constructor(private http: HttpClient) { }

  getSubLevels(levelId: number, userId?: number): Observable<any> {
    const requestBody: any = { levelId };
    if (userId) {
      requestBody.userId = userId;
    }
    return this.http.post(connLink + '/getSubLevels', requestBody);
  }

  // Complete a level for a user
  completeLevel(userId: number, levelId: number): Observable<any> {
    return this.http.post(connLink + '/api/user-level/upsert', {
      userId,
      levelId,
      isComplete: true
    });
  }
} 