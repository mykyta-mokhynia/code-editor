import { CUSTOM_ELEMENTS_SCHEMA, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonicModule } from '@ionic/angular';
import { PageState } from 'src/app/models/page-state.enum';
import { TestPageState } from 'src/app/models/test-page-state.enum';
import { NavStateService } from 'src/app/services/nav-state.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'test',
  templateUrl: './test.page.html',
  styleUrls: ['./test.page.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class TestPage implements OnInit, OnDestroy {  
  TestPageState = TestPageState;
  currentTestState: TestPageState = TestPageState.LIST;
  
  currentDemo: 'none' | 'codeEditor' = 'none';
  @ViewChild('testSwiper') testSwiper!: ElementRef;
  
  get isTestDetail(): boolean {
    return this.currentTestState !== TestPageState.LIST;
  }
  
  private navSubscription?: Subscription;
  
  constructor(private navStateService: NavStateService) { }

  ngOnInit() {
    this.navStateService.setState(PageState.TEST);
    this.navStateService.setTestDetail(this.isTestDetail);
    this.navSubscription = this.navStateService.back$.subscribe(state => {
      this.onNavBackClick(state);
    });
  }

  ngOnDestroy(): void {
    this.navSubscription?.unsubscribe();
    this.navStateService.setTestDetail(false);
  }

  showCodeEditor() {
    this.currentDemo = 'codeEditor';
    this.currentTestState = TestPageState.CODE_EDITOR;
    this.slideTo(1);
    this.navStateService.setTestDetail(this.isTestDetail);
    
    // Force change detection to trigger animation
    setTimeout(() => {
      // This will trigger the isTestDetail getter and update nav-module
    }, 0);
  }

  clearDemo() {
    this.currentDemo = 'none';
    this.currentTestState = TestPageState.LIST;
    this.slideTo(0);
    this.navStateService.setTestDetail(this.isTestDetail);
  }

  onTestSwiperSlideChange(event: any) {
    const index = event.target?.activeIndex ?? 0;
    if (index === 0) {
      this.currentDemo = 'none';
      this.currentTestState = TestPageState.LIST;
      this.navStateService.setTestDetail(this.isTestDetail);
    } else if (index === 1) {
      this.currentDemo = 'codeEditor';
      this.currentTestState = TestPageState.CODE_EDITOR;
      this.navStateService.setTestDetail(this.isTestDetail);
    }
  }

  private slideTo(index: number) {
    const instance = this.testSwiper?.nativeElement?.swiper;
    if (instance) {
      instance.slideTo(index);
    }
  }

  onNavBackClick(targetState: PageState) {
    // Если пришёл TEST — это сигнал вернуться к списку тестов
    if (targetState === PageState.TEST) {
      this.clearDemo();
      return;
    }
  }

  onTestComponentBack() {
    this.clearDemo();
  }
}
