import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { forkJoin, Subscription, filter, take } from 'rxjs';
import { CourseComplete } from 'node/src/types';
import { PageState } from 'src/app/models/page-state.enum';
import { CourseService } from 'src/app/services/api/user/course.service';
import { Router } from '@angular/router';
import {
  CurrentUserLeaderboardEntry,
  LeaderboardService
} from 'src/app/services/api/user/leaderboard.service';
import { ApiUser, UserService } from 'src/app/services/api/user/user.service';
import { NavStateService } from 'src/app/services/nav-state.service';
import { InitialsAvatarComponent } from 'src/app/components/initials-avatar/initials-avatar.component';

interface DashboardCourseCard {
  id: number;
  title: string;
  difficulty: number;
  levelsComplete: number;
  levelCount: number;
  progressPercent: number;
  nextLevelLabel: string;
  isFavourite: boolean;
  pointsEarned: number;
  totalPoints: number;
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.page.html',
  styleUrls: ['./dashboard.page.scss'],
  standalone: true,
  imports: [CommonModule, InitialsAvatarComponent]
})
export class DashboardPage implements OnInit, OnDestroy {
  loading = true;
  error = '';

  inProgressCourses: DashboardCourseCard[] = [];
  favouriteCourses: DashboardCourseCard[] = [];
  currentUserStats: CurrentUserLeaderboardEntry | null = null;
  currentUser: ApiUser | null = null;

  private subscriptions = new Subscription();

  constructor(
    private userService: UserService,
    private courseService: CourseService,
    private leaderboardService: LeaderboardService,
    private navStateService: NavStateService,
    private router: Router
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
        .subscribe(user => {
          this.loadDashboard(user);
        })
    );
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
  }

  get currentStreak(): number {
    return this.currentUserStats?.currentStreak ?? 0;
  }

  get currentDisplayName(): string {
    return this.currentUser?.nickname || 'Builder';
  }

  openCourse(courseId: number): void {
    this.router.navigate(['/home', 'course', courseId]);
  }

  private loadDashboard(user: ApiUser): void {
    this.loading = true;
    this.error = '';
    this.currentUser = user;

    this.subscriptions.add(
      forkJoin({
        courses: this.courseService.getCourses(user.id, user.lastLangId),
        leaderboard: this.leaderboardService.getLeaderboard(user.id)
      }).subscribe({
        next: ({ courses, leaderboard }) => {
          const courseCards = this.buildCourseCards(courses);
          this.inProgressCourses = courseCards
            .filter(course => course.levelsComplete > 0 && course.levelsComplete < course.levelCount)
            .sort((a, b) => b.progressPercent - a.progressPercent || b.pointsEarned - a.pointsEarned);

          this.favouriteCourses = courseCards
            .filter(course => course.isFavourite)
            .sort((a, b) => b.progressPercent - a.progressPercent || a.title.localeCompare(b.title));

          this.currentUserStats = leaderboard.currentUser;
          this.loading = false;
        },
        error: (error) => {
          console.error('Error loading dashboard:', error);
          this.error = 'Failed to load dashboard right now.';
          this.loading = false;
        }
      })
    );
  }

  private buildCourseCards(courses: CourseComplete[]): DashboardCourseCard[] {
    return courses.map(course => {
      const levelCount = Math.max(Number(course.course.levelCount ?? 0), 0);
      const levelsComplete = Math.min(
        Math.max(Number(course.userCourse?.levelsComplete ?? 0), 0),
        levelCount || Number(course.userCourse?.levelsComplete ?? 0)
      );
      const difficulty = Math.max(Number(course.course.difficulty ?? 1), 1);
      const progressPercent = levelCount > 0
        ? Math.round((levelsComplete / levelCount) * 100)
        : 0;
      const nextLevelNumber = Math.min(levelsComplete + 1, Math.max(levelCount, 1));

      return {
        id: course.course.id,
        title: course.courseLang?.[0]?.title || `Course #${course.course.id}`,
        difficulty,
        levelsComplete,
        levelCount,
        progressPercent,
        nextLevelLabel: `Next level ${nextLevelNumber}`,
        isFavourite: course.userCourse?.isFavourite === true,
        pointsEarned: levelsComplete * difficulty,
        totalPoints: levelCount * difficulty
      };
    });
  }
}
