import { StrokeRendererService } from '../../services/code-editor-services/stroke-renderer.service';
import { StrokeType, type Stroke } from '../../types/code-editor/stroke.types';
import { editorTestProviders } from 'src/testing/editor-test-providers';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { IonicModule } from '@ionic/angular';

import { CodeEditorComponent } from './code-editor.component';

describe('CodeEditorComponent', () => {
  let component: CodeEditorComponent;
  let fixture: ComponentFixture<CodeEditorComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      providers: editorTestProviders(),
      imports: [CodeEditorComponent, IonicModule.forRoot()]
    }).compileComponents();

    fixture = TestBed.createComponent(CodeEditorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('does not swallow the edit following an identical external patch', () => {
    const row: Stroke = { id: 1, type: StrokeType.TEXT, text: 'a', depth: 0, flags: 0 };
    component.setExternalStrokes([row]);
    const changes = spyOn(component.strokesChange, 'emit');
    component.applyExternalStrokePatch([row]);
    const renderer = fixture.debugElement.injector.get(StrokeRendererService);
    renderer.bulkUpdateStrokes([{ id: 1, text: 'b' }]);
    expect(changes).toHaveBeenCalledOnceWith([{ ...row, text: 'b' }]);
  });

  it('keeps previous arrays intact and recognizes type-only patches', () => {
    const renderer = fixture.debugElement.injector.get(StrokeRendererService);
    const original = [{ id: 1, type: StrokeType.TEXT, text: 'a', depth: 0, flags: 0 }];
    renderer.updateStrokes(original);
    renderer.insertStrokeAfter(1, { ...original[0], id: 2 });
    expect(original.length).toBe(1);
    renderer.bulkUpdateStrokes([{ id: 2, type: StrokeType.SELF }]);
    const beforeDelete = renderer.currentStrokes;
    renderer.deleteStroke(1);
    expect(beforeDelete.length).toBe(2);
    expect(renderer.currentStrokes[0].type).toBe(StrokeType.SELF);
  });
});
