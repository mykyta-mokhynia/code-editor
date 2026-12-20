import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { connLink } from "src/global";
import { ValidationResult, ValidationError } from './validator.interface';
import { HTMLValidatorService } from './validators/html-validator.service';
import { CSSValidatorService } from './validators/css-validator.service';
import { JSValidatorService } from './validators/js-validator.service';

@Injectable({
    providedIn: 'root'
})
export class ValidationOrchestratorService {

    constructor(
        private htmlValidator: HTMLValidatorService,
        private cssValidator: CSSValidatorService,
        private jsValidator: JSValidatorService,
        private http: HttpClient
    ) { }

    validateAll(html: string = '', css: string = '', js: string = '', rules: any = {}): [boolean, { htmlErrors: ValidationError[], cssErrors: ValidationError[], jsErrors: ValidationError[] }] {
        const htmlResult = this.htmlValidator.validate(html, rules.html || []) as ValidationResult;
        const cssResult = this.cssValidator.validate(css, rules.css || []) as ValidationResult;
        const jsResult = this.jsValidator.validate(js, rules.js || []) as ValidationResult;

        return [(htmlResult.isValid && cssResult.isValid && jsResult.isValid), { htmlErrors: htmlResult.errors, cssErrors: cssResult.errors, jsErrors: jsResult.errors }];
    }

    validateTask(taskId: number, html: string = '', css: string = '', js: string = '', rules: any = {}) {
        return this.http.post(`${connLink}/validators/checkTask`, {
            taskId,
            html,
            css,
            js,
            rules
        });
    }
}
