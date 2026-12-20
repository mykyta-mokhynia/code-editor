import { Component, Input, Output, EventEmitter, OnInit, OnDestroy, HostListener } from '@angular/core';
import { PageState } from 'src/app/models/page-state.enum';
import { CommonModule } from '@angular/common';
import { UserService } from 'src/app/services/api/user/user.service';
import { RouterModule } from '@angular/router';
import { ThemeService } from 'src/app/services/theme.service';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { EditProfileModalComponent } from '../edit-profile-modal/edit-profile-modal.component';
import { InitialsAvatarComponent } from '../initials-avatar/initials-avatar.component';

@Component({
  selector: 'nav-module',
  templateUrl: './nav-module.component.html',
  styleUrls: ['./nav-module.component.scss'],
  standalone: true,
  imports: [CommonModule, RouterModule, MatDialogModule, InitialsAvatarComponent]
})
export class NavModuleComponent implements OnInit, OnDestroy {

  private _currentState!: PageState;

  /** flag for back button animation */
  backActive = false;

  /** flag for test detail state */
  @Input()
  set isTestDetail(value: boolean) {
    this._isTestDetail = value;
    // Force update backActive when isTestDetail changes
    this.updateBackActive();
  }
  get isTestDetail(): boolean {
    return this._isTestDetail;
  }
  private _isTestDetail: boolean = false;

  /** flag for showing user menu */
  showUserMenu = false;

  /** flag for side menu visibility */
  isMenuOpen = false;

  /** when parent passes new state, setter immediately fixes backActive */
  @Input()
  set currentState(state: PageState) {
    this._currentState = state;
    this.updateBackActive();
  }
  get currentState(): PageState {
    return this._currentState;
  }

  @Output() changeStateBack: EventEmitter<PageState> = new EventEmitter();

  constructor(
    private userService: UserService,
    private themeService: ThemeService,
    private dialog: MatDialog
  ) { }

  ngOnInit(): void {
    // Add click listener on initialization
    document.addEventListener('click', this.handleDocumentClick.bind(this));
  }

  ngOnDestroy(): void {
    // Remove listener on component destruction
    document.removeEventListener('click', this.handleDocumentClick.bind(this));
  }

  @HostListener('document:click', ['$event'])
  handleDocumentClick(event: Event): void {
    const target = event.target as HTMLElement;
    const iconElement = document.querySelector('.icon') as HTMLElement;
    const menuElement = document.querySelector('.user-menu') as HTMLElement;

    // Check that click was not on icon or menu
    if (this.showUserMenu &&
      !iconElement?.contains(target) &&
      !menuElement?.contains(target)) {
      this.showUserMenu = false;
    }
  }

  toggleUserMenu(event: Event): void {
    event.stopPropagation(); // Prevent event bubbling
    this.showUserMenu = !this.showUserMenu;
  }

  editProfile(event: Event): void {
    event.stopPropagation();
    const currentUser = this.userService.currentUser;
    if (!currentUser) return;

    this.showUserMenu = false;

    this.dialog.open(EditProfileModalComponent, {
      data: { user: currentUser },
      width: '100vw',
      height: '100vh',
      maxWidth: '100vw',
      maxHeight: '100vh',
      panelClass: 'full-screen-modal'
    });
  }

  logout(event: Event): void {
    event.stopPropagation(); // Prevent event bubbling
    this.userService.logout();
    this.showUserMenu = false;
  }

  /** toggles side menu open/close */
  toggleSideMenu(): void {
    this.isMenuOpen = !this.isMenuOpen;
  }

  /** closes side menu (used by overlay click) */
  closeSideMenu(): void {
    this.isMenuOpen = false;
  }

  /** expose current user for template checks (e.g., isAdmin) */
  get user() {
    return this.userService.currentUser;
  }

  // expose enum to template
  PageState = PageState;

  private updateBackActive(): void {
    // back button is active on sub-pages, when in test detail, or when in admin editor
    this.backActive = (this._currentState === PageState.LEVELS ||
      this._currentState === PageState.LEVEL ||
      this._currentState === PageState.SUB_LEVEL) ||
      (this._currentState === PageState.TEST && this._isTestDetail) ||
      (this._currentState === PageState.ADMIN && this._isTestDetail); // isTestDetail используется для admin editor
  }

  onMenuOrBackClick(): void {
    // На главных страницах (COURSES, ADMIN без editor) или на списке тестов — открываем меню, иначе — назад
    if (this.currentState === PageState.COURSES ||
      (this.currentState === PageState.ADMIN && !this.isTestDetail) ||
      (this.currentState === PageState.TEST && !this.isTestDetail)) {
      this.toggleSideMenu();
    } else {
      this.onBackClick();
    }
  }

  onBackClick(): void {
    let target: PageState;
    switch (this.currentState) {
      case PageState.LEVELS:
        target = PageState.COURSES;
        break;
      case PageState.LEVEL:
        // Для LEVEL эмитим сам LEVEL, чтобы home.page мог перехватить и делегировать level component
        // Если level component не обработает, home.page сам вернется на LEVELS
        target = PageState.LEVEL;
        break;
      case PageState.SUB_LEVEL:
        target = PageState.LEVEL;
        break;
      case PageState.TEST:
        // внутри тестов назад возвращает в список тестов (обрабатывается на странице тестов)
        target = PageState.TEST;
        break;
      case PageState.ADMIN:
        // В admin editor возвращаем в список курсов (обрабатывается на странице admin)
        target = PageState.ADMIN;
        break;
      default:
        target = PageState.COURSES;
    }
    this.changeStateBack.emit(target);
  }

  toggleTheme(event: Event): void {
    event.stopPropagation();
    this.themeService.toggleTheme();
  }
}