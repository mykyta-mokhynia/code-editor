import { Injectable } from "@angular/core";
import { BehaviorSubject, Subject } from "rxjs";
import { PageState } from "../models/page-state.enum";

@Injectable({
  providedIn: "root"
})
export class NavStateService {
  private stateSubject = new BehaviorSubject<PageState>(PageState.COURSES);
  readonly state$ = this.stateSubject.asObservable();

  private isTestDetailSubject = new BehaviorSubject<boolean>(false);
  readonly isTestDetail$ = this.isTestDetailSubject.asObservable();

  private backSubject = new Subject<PageState>();
  readonly back$ = this.backSubject.asObservable();

  setState(state: PageState): void {
    this.stateSubject.next(state);
  }

  setTestDetail(isDetail: boolean): void {
    this.isTestDetailSubject.next(isDetail);
  }

  requestBack(target: PageState): void {
    this.backSubject.next(target);
  }
}

