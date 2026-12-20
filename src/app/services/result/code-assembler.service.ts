import { Injectable } from '@angular/core';

@Injectable({
    providedIn: 'root'
})
export class CodeAssemblerService {

    constructor() { }

    assemble(html: string = '', css: string = '', js: string = ''): string {
        // Basic wrapper for runtime error catching in the user's JS
        const jsWrapper = `
      try {
        ${js}
      } catch (error) {
        console.error('Runtime Error:', error.message);
        // Post message to parent to be caught by our ConsoleLogService via an event listener
        window.parent.postMessage({
          type: 'runtime-error',
          message: error.message,
          source: 'Runtime'
        }, '*');
      }
    `;

        return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          ${css}
        </style>
      </head>
      <body>
        ${html}
        <script>
          // Overwrite console.log to send messages to parent
          (function(){
              const oldLog = console.log;
              console.log = function(...args){
                  oldLog.apply(console, args);
                  window.parent.postMessage({
                      type: 'console-log',
                      message: args.join(' '),
                      source: 'Console'
                  }, '*');
              };
              const oldError = console.error;
              console.error = function(...args){
                  oldError.apply(console, args);
                  window.parent.postMessage({
                      type: 'console-error',
                      message: args.join(' '),
                      source: 'Console'
                  }, '*');
              };
          })();
          
          ${jsWrapper}
        </script>
      </body>
      </html>
    `;
    }
}
