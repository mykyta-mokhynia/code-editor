export interface CodeEditorInterface {
  data: any;
  codingLangId: number;
  onDataChange?: (data: any) => void;
}

export interface CodeEditorConfig {
  codingLangId: number;
  name: string;
  component: any;
} 