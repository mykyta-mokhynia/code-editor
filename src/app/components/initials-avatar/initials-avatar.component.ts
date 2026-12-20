import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-initials-avatar',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './initials-avatar.component.html',
  styleUrls: ['./initials-avatar.component.scss']
})
export class InitialsAvatarComponent {
  @Input() displayName = '';
  @Input() seed: string | number | null = null;
  @Input() size = 40;

  private readonly palette = [
    '#5F6F82',
    '#6B7280',
    '#6D6875',
    '#5B7065',
    '#7A6F5D',
    '#6B5F73',
    '#5F7A74',
    '#766C84'
  ];

  get initials(): string {
    const trimmed = (this.displayName || '').trim();
    if (!trimmed) {
      return '??';
    }

    const parts = trimmed
      .split(/\s+/)
      .filter(Boolean);

    if (parts.length >= 2) {
      return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toLocaleUpperCase();
    }

    return trimmed.slice(0, 2).toLocaleUpperCase();
  }

  get backgroundColor(): string {
    const source = String(this.seed ?? this.displayName ?? '');
    let hash = 0;

    for (let i = 0; i < source.length; i += 1) {
      hash = ((hash << 5) - hash) + source.charCodeAt(i);
      hash |= 0;
    }

    const index = Math.abs(hash) % this.palette.length;
    return this.palette[index];
  }

  get fontSize(): number {
    return Math.max(Math.round(this.size * 0.38), 12);
  }
}
