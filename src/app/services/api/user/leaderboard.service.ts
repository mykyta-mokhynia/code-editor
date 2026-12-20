import { Injectable } from "@angular/core";
import { HttpClient } from "@angular/common/http";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { connLink } from "src/global";

export interface LeaderboardEntry {
  userId: number;
  nickname: string;
  iconId: number | null;
  completedLevels: number;
  completedCourses: number;
  points: number;
  rank: number;
}

export interface CurrentUserLeaderboardEntry {
  userId: number;
  nickname: string;
  iconId: number | null;
  completedLevels: number;
  completedCourses: number;
  points: number;
  rank: number | null;
  currentStreak: number;
}

export type LeaderboardCategory = 'all' | 'web' | 'game' | 'mobile' | 'ai';

export interface LeaderboardData {
  leaderboard: LeaderboardEntry[];
  currentUser: CurrentUserLeaderboardEntry | null;
  totalUsers: number;
  limit: number;
}

interface LeaderboardResponse {
  success: boolean;
  data: LeaderboardData;
}

@Injectable({
  providedIn: 'root'
})
export class LeaderboardService {
  constructor(private http: HttpClient) {}

  getLeaderboard(currentUserId?: number, category: LeaderboardCategory = 'all'): Observable<LeaderboardData> {
    const payload: { currentUserId?: number; category: LeaderboardCategory } = { category };
    if (currentUserId) {
      payload.currentUserId = currentUserId;
    }

    return this.http.post<LeaderboardResponse>(
      `${connLink}/getLeaderboard`,
      payload
    ).pipe(
      map(response => response.data)
    );
  }
}
