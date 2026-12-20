import { CommonModule, Location } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';

type ErrorMode = 'not-found' | 'error' | 'offline';

interface ErrorStateViewModel {
  readonly statusCode: string;
  readonly icon: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly description: string;
  readonly retryLabel: string;
}

@Component({
  selector: 'app-error',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './error.page.html',
  styleUrls: ['./error.page.scss']
})
export class ErrorPage implements OnInit, OnDestroy {
  mode: ErrorMode = 'error';
  isOnline = navigator.onLine;

  private readonly subscriptions = new Subscription();

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly location: Location
  ) {}

  ngOnInit(): void {
    this.subscriptions.add(
      this.route.data.subscribe(data => {
        const routeMode = data['mode'];
        this.mode = this.isMode(routeMode) ? routeMode : 'error';
      })
    );

    window.addEventListener('online', this.handleConnectivityChange);
    window.addEventListener('offline', this.handleConnectivityChange);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    window.removeEventListener('online', this.handleConnectivityChange);
    window.removeEventListener('offline', this.handleConnectivityChange);
  }

  get viewModel(): ErrorStateViewModel {
    if (this.mode === 'not-found') {
      return {
        statusCode: '404',
        icon: 'travel_explore',
        eyebrow: 'Page not found',
        title: 'This page does not exist',
        description: 'The address may be outdated, or the page has been moved to another route.',
        retryLabel: 'Try again'
      };
    }

    if (this.mode === 'offline') {
      return {
        statusCode: 'OFFLINE',
        icon: 'wifi_off',
        eyebrow: 'Connection lost',
        title: this.isOnline ? 'Network is back online' : 'You are offline',
        description: this.isOnline
          ? 'Connection is restored. You can reload this page or return to the app.'
          : 'Check your internet connection and retry once you are online again.',
        retryLabel: this.isOnline ? 'Reload now' : 'Retry connection'
      };
    }

    return {
      statusCode: '500',
      icon: 'error_outline',
      eyebrow: 'Application error',
      title: 'Something went wrong',
      description: 'An unexpected error interrupted this flow. You can retry or continue from home.',
      retryLabel: 'Retry'
    };
  }

  goHome(): void {
    this.router.navigateByUrl('/home');
  }

  goBack(): void {
    this.location.back();
  }

  retry(): void {
    if (this.mode === 'not-found') {
      this.router.navigateByUrl('/home');
      return;
    }

    window.location.reload();
  }

  private readonly handleConnectivityChange = (): void => {
    this.isOnline = navigator.onLine;
  };

  private isMode(value: unknown): value is ErrorMode {
    return value === 'not-found' || value === 'error' || value === 'offline';
  }
}
