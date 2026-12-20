import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { filter, Subscription, take } from 'rxjs';
import { InitialsAvatarComponent } from 'src/app/components/initials-avatar/initials-avatar.component';
import { PageState } from 'src/app/models/page-state.enum';
import {
  LeaderboardCategory,
  LeaderboardEntry,
  LeaderboardService
} from 'src/app/services/api/user/leaderboard.service';
import { ApiUser, UserService } from 'src/app/services/api/user/user.service';
import { NavStateService } from 'src/app/services/nav-state.service';

@Component({
  selector: 'app-leaderboard',
  templateUrl: './leaderboard.page.html',
  styleUrls: ['./leaderboard.page.scss'],
  standalone: true,
  imports: [CommonModule, InitialsAvatarComponent]
})
export class LeaderboardPage implements OnInit, OnDestroy {
  private static readonly MIN_LEADERBOARD_ENTRIES = 10;
  private static readonly MOCK_NAMES = [
    'Marsha Fisher',
    'Juanita Cormier',
    'Tamara Schmidt',
    'Ricardo Veum',
    'Gary Sanford',
    'Becky Bartell',
    'Nina Cole',
    'Derek Miller',
    'Sophie Boyd',
    'Liam Carter'
  ];

  loading = true;
  error = '';
  leaderboard: LeaderboardEntry[] = [];
  totalUsers = 0;
  currentUserId: number | null = null;
  readonly selectedCategory: LeaderboardCategory = 'all';

  private readonly subscriptions = new Subscription();

  constructor(
    private userService: UserService,
    private leaderboardService: LeaderboardService,
    private navStateService: NavStateService
  ) {}

  ngOnInit(): void {
    this.navStateService.setState(PageState.COURSES);
    this.navStateService.setTestDetail(false);

    this.subscriptions.add(
      this.userService.user$
        .pipe(
          filter((user): user is ApiUser => user !== null),
          take(1)
        )
        .subscribe((user) => {
          this.currentUserId = user.id;
          this.loadLeaderboard(user.id);
        })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  get rankedLeaderboard(): LeaderboardEntry[] {
    return [...this.leaderboard].sort((a, b) => a.rank - b.rank);
  }

  get podiumEntries(): LeaderboardEntry[] {
    const firstThree = this.rankedLeaderboard.slice(0, 3);
    const first = firstThree.find((entry) => entry.rank === 1);
    const second = firstThree.find((entry) => entry.rank === 2);
    const third = firstThree.find((entry) => entry.rank === 3);

    return [second, first, third].filter((entry): entry is LeaderboardEntry => !!entry);
  }

  get listEntries(): LeaderboardEntry[] {
    return this.rankedLeaderboard.slice(3);
  }

  get visiblePlayersCount(): number {
    return this.leaderboard.length;
  }

  isCurrentUser(userId: number): boolean {
    return this.currentUserId === userId;
  }

  getRankLabel(rank: number | null | undefined): string {
    if (!rank || rank < 1) {
      return '—';
    }

    return `${rank}`;
  }

  trackByUserId(_: number, entry: LeaderboardEntry): number {
    return entry.userId;
  }

  private loadLeaderboard(userId: number): void {
    this.loading = true;
    this.error = '';

    this.subscriptions.add(
      this.leaderboardService.getLeaderboard(userId, this.selectedCategory).subscribe({
        next: ({ leaderboard, totalUsers }) => {
          this.leaderboard = this.ensureMinimumEntries(leaderboard);
          this.totalUsers = Math.max(totalUsers, this.leaderboard.length);
          this.loading = false;
        },
        error: (error) => {
          console.error('Error loading leaderboard:', error);
          this.error = 'Failed to load leaderboard right now.';
          this.loading = false;
        }
      })
    );
  }

  private ensureMinimumEntries(entries: LeaderboardEntry[]): LeaderboardEntry[] {
    const sorted = [...entries].sort((a, b) => a.rank - b.rank);
    if (sorted.length >= LeaderboardPage.MIN_LEADERBOARD_ENTRIES) {
      return sorted;
    }

    const filled = [...sorted];
    const startRank = filled.length ? filled[filled.length - 1].rank + 1 : 1;
    const startPoints = filled.length ? filled[filled.length - 1].points : 100;
    const missingCount = LeaderboardPage.MIN_LEADERBOARD_ENTRIES - filled.length;

    for (let idx = 0; idx < missingCount; idx++) {
      const rank = startRank + idx;
      const points = Math.max(startPoints - idx - 1, 1);
      const mockName = LeaderboardPage.MOCK_NAMES[idx % LeaderboardPage.MOCK_NAMES.length];

      filled.push({
        userId: -(rank + 1000),
        nickname: mockName,
        iconId: null,
        completedLevels: 0,
        completedCourses: 0,
        points,
        rank
      });
    }

    return filled;
  }
}
