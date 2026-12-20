import { Component, signal, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatSidenavModule } from '@angular/material/sidenav';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { CdkDragDrop, DragDropModule, moveItemInArray } from '@angular/cdk/drag-drop';
import { Group, Tab, Note } from './data/models';
import { GroupsService } from './data/groups.service';
import { TabsService } from './data/tabs.service';
import { NotesService } from './data/notes.service';
import { MatDialog } from '@angular/material/dialog';
import { TextInputDialogComponent, TextInputData } from './dialogs/text-input-dialog';
import { ConfirmDialogComponent, ConfirmData } from './dialogs/confirm-dialog';
import { NotesComponent } from './components/notes/notes';

// Расширенные интерфейсы для работы в компоненте
interface GroupWithTabs extends Group {
  tabs: TabWithNotes[];
}

interface TabWithNotes extends Tab {
  notes: Note[];
}

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatSidenavModule,
    MatToolbarModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    DragDropModule,
    NotesComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss'
})
export class AppComponent implements OnInit {
  title = signal('Notes');
  
  @ViewChild(NotesComponent) notesComponent!: NotesComponent;
  
  groups: GroupWithTabs[] = [];

  expandedGroups = new Set<number>();
  expandedTabs = new Set<number>();
  selectedNote: Note | null = null;
  private _searchQuery = '';
  
  get searchQuery(): string {
    return this._searchQuery;
  }
  
  set searchQuery(value: string) {
    this._searchQuery = value;
    this.updateExpandStateForSearch();
  }

  // Режим редактирования
  isEditing = false;

  // Параметры для управления скрытием при drag
  tabDrag = false;
  themeDrag = false;

  constructor(
    private groupsService: GroupsService,
    private tabsService: TabsService,
    private notesService: NotesService,
    private dialog: MatDialog
  ) {}

  ngOnInit() {
    this.loadData();
  }

  private loadData() {
    // Загружаем группы
    this.groupsService.getAll().subscribe({
      next: (groups) => {
        // Сортируем группы по order
        const sortedGroups = groups.sort((a, b) => (a.order || 0) - (b.order || 0));
        this.groups = sortedGroups.map(group => ({ ...group, tabs: [] }));
        
        // Загружаем вкладки для каждой группы
        this.groups.forEach(group => {
          this.tabsService.getByGroupId(group.id!).subscribe({
            next: (tabs) => {
              // Сортируем вкладки по order
              const sortedTabs = tabs.sort((a, b) => (a.order || 0) - (b.order || 0));
              group.tabs = sortedTabs.map(tab => ({ ...tab, notes: [] }));
              
              // Загружаем заметки для каждой вкладки
              sortedTabs.forEach(tab => {
                this.notesService.getByTabId(tab.id!).subscribe({
                  next: (notes) => {
                    const tabWithNotes = group.tabs.find(t => t.id === tab.id);
                    if (tabWithNotes) {
                      // Сортируем заметки по order
                      tabWithNotes.notes = notes.sort((a, b) => (a.order || 0) - (b.order || 0));
                    }
                  },
                  error: (error) => console.error('Error loading notes:', error)
                });
              });
            },
            error: (error) => console.error('Error loading tabs:', error)
          });
        });
      },
      error: (error) => console.error('Error loading groups:', error)
    });
  }

  get filteredGroups(): GroupWithTabs[] {
    if (!this.searchQuery.trim()) {
      return this.groups;
    }
    
    const query = this.searchQuery.toLowerCase();
    
    return this.groups.map(group => {
      // Проверяем совпадение с группой
      const groupMatches = group.name.toLowerCase().includes(query);
      
      // Фильтруем вкладки
      const filteredTabs = group.tabs.map(tab => {
        const tabMatches = tab.name.toLowerCase().includes(query);
        
        // Фильтруем заметки
        const filteredNotes = tab.notes.filter(note =>
          note.title.toLowerCase().includes(query)
        );
        
        return {
          ...tab,
          notes: filteredNotes,
          _hasMatch: tabMatches || filteredNotes.length > 0
        } as TabWithNotes & { _hasMatch: boolean };
      }).filter((tab): tab is TabWithNotes & { _hasMatch: boolean } => (tab as any)._hasMatch);
      
      return {
        ...group,
        tabs: filteredTabs,
        _hasMatch: groupMatches || filteredTabs.length > 0
      } as GroupWithTabs & { _hasMatch: boolean };
    }).filter((group): group is GroupWithTabs & { _hasMatch: boolean } => (group as any)._hasMatch);
  }

  private updateExpandStateForSearch() {
    if (!this.searchQuery.trim()) {
      // Если поиск пустой, ничего не делаем (оставляем как есть)
      return;
    }
    
    const query = this.searchQuery.toLowerCase();
    
    this.groups.forEach(group => {
      if (!group.id) return;
      
      const groupMatches = group.name.toLowerCase().includes(query);
      
      // Проверяем вкладки
      let hasTabMatch = false;
      let hasNoteMatch = false;
      
      group.tabs.forEach(tab => {
        if (!tab.id) return;
        
        const tabMatches = tab.name.toLowerCase().includes(query);
        const noteMatches = tab.notes.some(note => 
          note.title.toLowerCase().includes(query)
        );
        
        if (tabMatches) {
          hasTabMatch = true;
          // Если найдена вкладка - раскрываем только группу
          this.expandedGroups.add(group.id!);
        }
        
        if (noteMatches) {
          hasNoteMatch = true;
          // Если найдена заметка - раскрываем всю иерархию
          this.expandedGroups.add(group.id!);
          this.expandedTabs.add(tab.id!);
        }
      });
      
      // Если совпадает только группа - оставляем свернутой
      if (groupMatches && !hasTabMatch && !hasNoteMatch) {
        this.expandedGroups.delete(group.id);
      }
    });
  }

  toggleGroup(group: Group) {
    if (group.id) {
    if (this.expandedGroups.has(group.id)) {
      this.expandedGroups.delete(group.id);
    } else {
      this.expandedGroups.add(group.id);
      }
    }
  }

  toggleTab(tab: Tab) {
    if (tab.id) {
    if (this.expandedTabs.has(tab.id)) {
      this.expandedTabs.delete(tab.id);
    } else {
      this.expandedTabs.add(tab.id);
      }
    }
  }

  selectNote(note: Note) {
    // Если переключаемся на другую заметку во время редактирования, предупреждаем
    if (this.isEditing && this.selectedNote?.id !== note.id) {
      const dialogData: ConfirmData = {
        title: 'Несохраненные изменения',
        message: 'У вас есть несохраненные изменения. Сохранить перед переключением?',
        confirmText: 'Сохранить',
        cancelText: 'Отменить изменения',
        type: 'warning'
      };

      const dialogRef = this.dialog.open(ConfirmDialogComponent, {
        data: dialogData,
        width: '400px'
      });

      dialogRef.afterClosed().subscribe(result => {
        if (result) {
          // Сохраняем и потом переключаемся
          this.saveNote();
          setTimeout(() => {
            this.selectedNote = note;
            this.isEditing = false;
          }, 100);
        } else {
          // Просто переключаемся без сохранения
          this.isEditing = false;
          this.selectedNote = note;
        }
      });
    } else {
      this.selectedNote = note;
    }
  }

  startEditing() {
    if (this.selectedNote) {
      this.isEditing = true;
    }
  }

  saveNote() {
    if (this.selectedNote && this.notesComponent) {
      const content = this.notesComponent.getContent();
      
      // Проверяем, не пустой ли контент
      const isEmpty = !content || content === '<p></p>' || content.trim() === '' || content === '<p><br></p>';
      const hadContent = this.selectedNote.content && 
                        this.selectedNote.content !== '<p></p>' && 
                        this.selectedNote.content.trim() !== '';
      
      // Если была заметка с контентом и теперь пустая - предупреждаем
      if (isEmpty && hadContent) {
        const dialogData: ConfirmData = {
          title: 'Сохранить пустую заметку?',
          message: 'Вы собираетесь сохранить пустую заметку. Весь предыдущий контент будет удален. Продолжить?',
          confirmText: 'Да, сохранить',
          cancelText: 'Отмена',
          type: 'warning'
        };

        const dialogRef = this.dialog.open(ConfirmDialogComponent, {
          data: dialogData,
          width: '400px'
        });

        dialogRef.afterClosed().subscribe(result => {
          if (result && this.selectedNote) {
            this.selectedNote.content = content;
            this.performNoteSave();
          }
        });
      } else {
        // Обычное сохранение
        this.selectedNote.content = content;
        this.performNoteSave();
      }
    }
  }

  private performNoteSave() {
    if (this.selectedNote) {
      console.log('Saving note:', this.selectedNote.id, 'Content length:', this.selectedNote.content?.length);
      console.log('Content preview:', this.selectedNote.content?.substring(0, 100));
      
      this.notesService.update(this.selectedNote).subscribe({
        next: () => {
          this.isEditing = false;
          console.log('Note saved successfully');
        },
        error: (error) => console.error('Error saving note:', error)
      });
    }
  }

  cancelEditing() {
    this.isEditing = false;
    // Перезагружаем заметку, чтобы отменить изменения
    if (this.selectedNote?.id) {
      this.notesService.getById(this.selectedNote.id).subscribe({
        next: (note) => {
          this.selectedNote = note;
        },
        error: (error) => console.error('Error reloading note:', error)
      });
    }
  }

  onGroupDrop(event: any) {
    if (event.previousIndex !== event.currentIndex) {
      moveItemInArray(this.groups, event.previousIndex, event.currentIndex);
      
      // Сохраняем новый порядок в базу данных
      this.groupsService.updateOrder(this.groups).subscribe({
        next: () => console.log('Groups order saved'),
        error: (error) => console.error('Error saving groups order:', error)
      });
    }
  }

  onTabDrop(event: any, groupId: number) {
    if (event.previousIndex !== event.currentIndex) {
      const group = this.groups.find(g => g.id === groupId);
      if (group) {
        moveItemInArray(group.tabs, event.previousIndex, event.currentIndex);
        
        // Сохраняем новый порядок в базу данных
        this.tabsService.updateOrder(group.tabs).subscribe({
          next: () => console.log('Tabs order saved'),
          error: (error) => console.error('Error saving tabs order:', error)
        });
      }
    }
  }

  onNoteDrop(event: any, tabId: number) {
    if (event.previousIndex !== event.currentIndex) {
      const group = this.groups.find(g => g.tabs.some(t => t.id === tabId));
      if (group) {
        const tab = group.tabs.find(t => t.id === tabId);
        if (tab) {
          moveItemInArray(tab.notes, event.previousIndex, event.currentIndex);
          
          // Сохраняем новый порядок в базу данных
          this.notesService.updateOrder(tab.notes).subscribe({
            next: () => console.log('Notes order saved'),
            error: (error) => console.error('Error saving notes order:', error)
          });
        }
      }
    }
  }

  addGroup() {
    const dialogData: TextInputData = {
      title: 'Создать группу',
      label: 'Название группы',
      placeholder: 'Введите название группы',
      value: '',
      confirmText: 'Создать',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim()) {
        const newGroup: Omit<Group, 'id'> = {
          name: result.trim()
        };
        this.groupsService.add(newGroup).subscribe({
          next: (group) => {
            this.groups.push({ ...group, tabs: [] });
          },
          error: (error) => console.error('Error adding group:', error)
        });
      }
    });
  }

  editGroup(group: Group) {
    const dialogData: TextInputData = {
      title: 'Редактировать группу',
      label: 'Название группы',
      placeholder: 'Введите новое название',
      value: group.name,
      confirmText: 'Сохранить',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim() && result.trim() !== group.name) {
        group.name = result.trim();
        this.groupsService.update(group).subscribe({
          error: (error) => console.error('Error updating group:', error)
        });
      }
    });
  }

  deleteGroup(group: Group) {
    const dialogData: ConfirmData = {
      title: 'Удалить группу',
      message: `Вы уверены, что хотите удалить группу "${group.name}" и все её вкладки и заметки?`,
      confirmText: 'Удалить',
      cancelText: 'Отмена',
      type: 'danger'
    };

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && group.id) {
        this.groupsService.delete(group.id).subscribe({
          next: () => {
            const index = this.groups.findIndex(g => g.id === group.id);
            if (index > -1) {
              this.groups.splice(index, 1);
              // Очищаем выбранную заметку если она была из удаленной группы
              if (this.selectedNote) {
                const noteInDeletedGroup = this.groups.some(g => 
                  g.tabs.some(t => t.notes.some(n => n.id === this.selectedNote?.id))
                );
                if (!noteInDeletedGroup) {
                  this.selectedNote = null;
                }
              }
            }
          },
          error: (error) => console.error('Error deleting group:', error)
        });
      }
    });
  }

  addTab(groupId: number) {
    const dialogData: TextInputData = {
      title: 'Создать вкладку',
      label: 'Название вкладки',
      placeholder: 'Введите название вкладки',
      value: '',
      confirmText: 'Создать',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim()) {
        const group = this.groups.find(g => g.id === groupId);
        if (group) {
          const newTab: Omit<Tab, 'id'> = {
            name: result.trim(),
            groupId: groupId
          };
          this.tabsService.add(newTab).subscribe({
            next: (tab) => {
              group.tabs.push({ ...tab, notes: [] });
            },
            error: (error) => console.error('Error adding tab:', error)
          });
        }
      }
    });
  }

  editTab(tab: Tab) {
    const dialogData: TextInputData = {
      title: 'Редактировать вкладку',
      label: 'Название вкладки',
      placeholder: 'Введите новое название',
      value: tab.name,
      confirmText: 'Сохранить',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim() && result.trim() !== tab.name) {
        tab.name = result.trim();
        this.tabsService.update(tab).subscribe({
          error: (error) => console.error('Error updating tab:', error)
        });
      }
    });
  }

  deleteTab(tab: Tab) {
    const dialogData: ConfirmData = {
      title: 'Удалить вкладку',
      message: `Вы уверены, что хотите удалить вкладку "${tab.name}" и все её заметки?`,
      confirmText: 'Удалить',
      cancelText: 'Отмена',
      type: 'danger'
    };

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && tab.id) {
        this.tabsService.delete(tab.id).subscribe({
          next: () => {
            this.groups.forEach(group => {
              const index = group.tabs.findIndex(t => t.id === tab.id);
              if (index > -1) {
                group.tabs.splice(index, 1);
                // Очищаем выбранную заметку если она была из удаленной вкладки
                if (this.selectedNote && this.selectedNote.tabId === tab.id) {
                  this.selectedNote = null;
                }
              }
            });
          },
          error: (error) => console.error('Error deleting tab:', error)
        });
      }
    });
  }

  addNote(tabId: number) {
    const dialogData: TextInputData = {
      title: 'Создать заметку',
      label: 'Название заметки',
      placeholder: 'Введите название заметки',
      value: '',
      confirmText: 'Создать',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim()) {
        const group = this.groups.find(g => g.tabs.some(t => t.id === tabId));
        if (group) {
          const tab = group.tabs.find(t => t.id === tabId);
          if (tab) {
            const newNote: Omit<Note, 'id'> = {
              tabId: tabId,
              title: result.trim(),
              content: ''
            };
            this.notesService.add(newNote).subscribe({
              next: (note) => {
                tab.notes.push(note);
              },
              error: (error) => console.error('Error adding note:', error)
            });
          }
        }
      }
    });
  }

  editNote(note: Note) {
    const dialogData: TextInputData = {
      title: 'Редактировать заметку',
      label: 'Название заметки',
      placeholder: 'Введите новое название',
      value: note.title,
      confirmText: 'Сохранить',
      cancelText: 'Отмена'
    };

    const dialogRef = this.dialog.open(TextInputDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && result.trim() && result.trim() !== note.title) {
        note.title = result.trim();
        this.notesService.update(note).subscribe({
          error: (error) => console.error('Error updating note:', error)
        });
      }
    });
  }

  deleteNote(note: Note) {
    const dialogData: ConfirmData = {
      title: 'Удалить заметку',
      message: `Вы уверены, что хотите удалить заметку "${note.title}"?`,
      confirmText: 'Удалить',
      cancelText: 'Отмена',
      type: 'danger'
    };

    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      data: dialogData,
      width: '400px'
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result && note.id) {
        this.notesService.delete(note.id).subscribe({
          next: () => {
            this.groups.forEach(group => {
              group.tabs.forEach(tab => {
                const index = tab.notes.findIndex(n => n.id === note.id);
                if (index > -1) {
                  tab.notes.splice(index, 1);
                  if (this.selectedNote?.id === note.id) {
                    this.selectedNote = null;
                  }
                }
              });
            });
          },
          error: (error) => console.error('Error deleting note:', error)
        });
      }
    });
  }

  trackByGroupId(index: number, group: Group): number {
    return group.id || 0;
  }

  trackByTabId(index: number, tab: Tab): number {
    return tab.id || 0;
  }

  trackByNoteId(index: number, note: Note): number {
    return note.id || 0;
  }

  onDragStarted(event?: any) {
    console.log('Drag started');
    document.body.classList.add('cdk-drag-dragging');
  }

  onDragEnded() {
    console.log('Drag ended');
    document.body.classList.remove('cdk-drag-dragging');
  }

  // Отдельные методы для разных типов drag
  onGroupDragStarted() {
    this.themeDrag = true;
  }

  onGroupDragEnded() {
    this.themeDrag = false;
  }

  onTabDragStarted() {
    this.tabDrag = true;
  }

  onTabDragEnded() {
    this.tabDrag = false;
  }
}