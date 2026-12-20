import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from 'src/environments/environment';

export interface ValidationError {
    type: 'val-error' | 'compare-error' | 'runtime-error' | 'hint';
    category?: 'structure' | 'text' | 'style' | 'intent';
    severity: 'error' | 'warning';
    strokeNum: number | null;
    text: string;
    ruleId: string;
    expected?: string;
    actual?: string;
    hint?: string;
}

export interface ConsoleLog {
    type: 'log' | 'error' | 'warn';
    content: string;
}

export interface CheckTaskResponse {
    passed: boolean;
    errors: ValidationError[];
    outputs: {
        display?: string;
        console?: ConsoleLog[];
    };
    meta: {
        projectType: string;
        langs: string[];
        durationMs?: number;
    };
}

@Injectable({
    providedIn: 'root'
})
export class TaskCheckService {
    private apiUrl = environment.apiUrl;

    constructor(private http: HttpClient) { }

    checkTask(taskId: number, userStrokes: any[]): Observable<CheckTaskResponse> {
        return this.http.post<CheckTaskResponse>(`${this.apiUrl}/validators/checkTask`, {
            taskId,
            userStrokes
        });
    }
}
