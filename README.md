# Code Editor

A visual programming workspace for learning HTML, CSS and JavaScript. Course authors define exercises and the blocks available in each lesson. Learners build a solution in the editor, preview the result and get feedback on their submission.

[Portfolio walkthrough](https://mykytamokhyniacv.com/en/projects/code-editor) · [Editor](src/app/components/code-editor) · [Course builder](src/app/components/course-editor) · [Validation](node/src/modules/validators)

## Follow an exercise through the code

1. **Authoring** — The [course structure editor](src/app/components/course-editor/course-structure-editor) organizes sections, levels and individual exercises. The [course services](src/app/services/course-editor-services) manage language-specific options.
2. **Editing** — Angular and Ionic render the workspace. [Node editing](src/app/services/code-editor-services/node-edit.service.ts) handles changes to the learner's document. [Collapse state](src/app/services/code-editor-services/collapsed-manager.service.ts) controls how much of the tree is visible.
3. **Checking** — The [validation pipeline](node/src/modules/validators/validation-pipeline.ts) coordinates checks. The [rule services](node/src/modules/validators/rule-services) include HTML linting and pattern matching.

## Build from source

Use Node.js 22 and npm. The Angular client imports shared TypeScript models from the backend, so keep both directories together.

```sh
npm ci --prefix node
npm ci
npm run build --prefix node
npm run build
```

The Express build goes to `node/dist` and the Angular build to `www`. Both compile without backend credentials.

## Verify changes

Run both suites from the repository root after installing the dependencies above. The Angular tests require Chrome or Chromium. Set `CHROME_BIN` if Karma cannot find your browser.

```sh
npm test -- --watch=false --browsers=ChromeHeadless --progress=false
npm test --prefix node
```

The client tests cover [text edit buffering](src/app/components/code-editor/text-edit-buffer.ts), [lesson previews](src/app/components/level/lesson.ts) and [course validation](src/app/components/course-editor/course-structure-editor/course-validation.ts). The server tests compile the API and check [task synchronization](node/src/modules/admin/course-tasks.ts) and [source assembly](node/src/modules/validators/source-code.ts) in memory. They do not connect to MySQL or Firebase.

## Running with your own infrastructure

This public snapshot includes client and server source. It excludes the original MySQL database, lesson data, uploads and credentials. A working deployment requires a compatible MySQL schema and a Firebase project. The repository does not include a complete database bootstrap.

- Review the [database layer](node/src/db) and [models](node/src/models) for the expected tables.
- Copy [node/.env.example](node/.env.example) to `node/.env`. Set the MySQL connection and point `FIREBASE_SERVICE_ACCOUNT_PATH` at a service account file outside the repository.
- Configure your Firebase web app in [the Angular environments](src/environments). Keep server credentials out of the web client.
- Run `npm run start:dev` for the Angular dev server on port 8100 and the API on port 3000. Use a private development environment. The local proxy forwards API requests to the backend.

The [assistant](node/src/modules/ai-assistant) and [translation service](node/src/modules/ai-translate) use an optional OpenAI key. Leave it unset when working with content that should stay local.
