import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export type AiAssistantAction = 'explain_task' | 'next_step' | 'explain_error' | 'tiny_example';

export interface AiAssistantValidationErrorInput {
  type: string;
  category?: string;
  text: string;
  hint?: string;
  strokeNum?: number | null;
}

export interface AiLevelHelpRequest {
  levelId: number | null;
  subLevelId: number | null;
  courseTitle?: string | null;
  selectedLanguage: number;
  taskText: string | null;
  userPrompt?: string;
  action: AiAssistantAction;
  code: {
    html?: string;
    css?: string;
    js?: string;
  };
  validation: {
    passed: boolean;
    errors: AiAssistantValidationErrorInput[];
  } | null;
}

export interface AiLevelHelpResult {
  summary: string;
  nextStep?: string;
  warnings?: string[];
  smallExample?: string;
  safeUsageNote?: string;
  blockedReason?: string;
}

export interface AiLevelHelpResponse {
  success: boolean;
  data: AiLevelHelpResult;
}

@Injectable({
  providedIn: 'root'
})
export class AiAssistantService {
  private apiUrl = environment.apiUrl;

  constructor(private http: HttpClient) {}

  getLevelHelp(payload: AiLevelHelpRequest): Observable<AiLevelHelpResponse> {
    return this.http.post<AiLevelHelpResponse>(`${this.apiUrl}/api/ai-assistant/level-help`, payload);
  }
}
