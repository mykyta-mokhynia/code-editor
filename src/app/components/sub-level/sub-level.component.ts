import { Component, Input, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ContentComponent } from '../content/content.component';
// import { CodeEditorComponent } from '../code-editor/code-editor.component';
// For Angular: we use Swiper Web Components
// import Swiper from 'swiper' is not needed if using Web Components

@Component({
  selector: 'sub-level',
  templateUrl: './sub-level.component.html',
  styleUrls: ['./sub-level.component.scss'],
  standalone: true,
  imports: [CommonModule, ContentComponent], // CodeEditorComponent removed - not used in template
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class SubLevelComponent {
  @Input() subLevels: any[] | null = null; // SubLevelComplete[] | null
}
