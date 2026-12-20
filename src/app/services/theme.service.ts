import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';

export type Theme = 'light' | 'dark';

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  private themeSubject = new BehaviorSubject<Theme>('light');
  public theme$: Observable<Theme> = this.themeSubject.asObservable();

  constructor() {
    // Load theme from localStorage or default to light
    const savedTheme = localStorage.getItem('theme') as Theme;
    if (savedTheme && (savedTheme === 'light' || savedTheme === 'dark')) {
      this.setTheme(savedTheme, false);
    } else {
      // Check system preference
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      const initialTheme = prefersDark ? 'dark' : 'light';
      this.setTheme(initialTheme, false);
    }
  }

  getCurrentTheme(): Theme {
    return this.themeSubject.value;
  }

  setTheme(theme: Theme, saveToStorage: boolean = true): void {
    this.themeSubject.next(theme);
    document.documentElement.setAttribute('data-theme', theme);
    
    // Обновляем meta теги для Safari (status bar и color-scheme)
    this.updateSafariMetaTags(theme);
    
    if (saveToStorage) {
      localStorage.setItem('theme', theme);
    }
  }

  private updateSafariMetaTags(theme: Theme): void {
    const bgColor = theme === 'dark' ? '#0F1117' : '#F6F4FA';
    const statusBarStyle = theme === 'dark' ? 'black-translucent' : 'default';

    // Обновляем apple-mobile-web-app-status-bar-style
    let statusBarMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (!statusBarMeta) {
      statusBarMeta = document.createElement('meta');
      statusBarMeta.setAttribute('name', 'apple-mobile-web-app-status-bar-style');
      document.head.appendChild(statusBarMeta);
    }
    statusBarMeta.setAttribute('content', statusBarStyle);

    // Обновляем theme-color для браузеров
    let themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (!themeColorMeta) {
      themeColorMeta = document.createElement('meta');
      themeColorMeta.setAttribute('name', 'theme-color');
      document.head.appendChild(themeColorMeta);
    }
    themeColorMeta.setAttribute('content', bgColor);

    // Для Safari также устанавливаем цвет на body (может помочь с прозрачными панелями)
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.backgroundColor = bgColor;
    }
  }

  toggleTheme(): void {
    const newTheme = this.themeSubject.value === 'light' ? 'dark' : 'light';
    this.setTheme(newTheme);
  }
}

