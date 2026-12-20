import { JsAvailableData } from 'node/src/models/business/coding_languages';

export const JS_AVAILABLE_BLOCKS: JsAvailableData[] = [
  {
    id: 'const-declaration',
    label: 'Const declaration',
    description: 'Creates an immutable binding for a value.',
    category: 'Variables',
    type: 'variable',
    template: 'const ${name} = ${value};',
    count: -1
  },
  {
    id: 'console-log',
    label: 'Console log',
    description: 'Outputs diagnostic information to the console.',
    category: 'Values',
    type: 'literal',
    template: 'console.log(${value});',
    count: -1
  },
  {
    id: 'let-declaration',
    label: 'Let declaration',
    description: 'Creates a mutable binding scoped to the current block.',
    category: 'Variables',
    type: 'variable',
    template: 'let ${name} = ${value};',
    count: -1
  },
  {
    id: 'function-declaration',
    label: 'Function declaration',
    description: 'Defines a reusable named function.',
    category: 'Functions',
    type: 'function',
    template: 'function ${name}(${params}) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'arrow-function',
    label: 'Arrow function',
    description: 'Lightweight function assigned to a variable.',
    category: 'Functions',
    type: 'arrow-function',
    template: 'const ${name} = (${params}) => {\n  ${body}\n};',
    count: -1
  },
  {
    id: 'async-function',
    label: 'Async function',
    description: 'Function that can await asynchronous operations.',
    category: 'Functions',
    type: 'async-function',
    template: 'async function ${name}(${params}) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'if-statement',
    label: 'If statement',
    description: 'Conditional branch that runs when the expression is truthy.',
    category: 'Control Flow',
    type: 'if',
    template: 'if (${condition}) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'for-loop',
    label: 'For loop',
    description: 'Iterates with an index, useful for running code a fixed number of times.',
    category: 'Control Flow',
    type: 'for',
    template: 'for (let ${index} = 0; ${index} < ${limit}; ${index}++) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'for-each-loop',
    label: 'For…of loop',
    description: 'Iterates over iterable values such as arrays.',
    category: 'Control Flow',
    type: 'for-each',
    template: 'for (const ${item} of ${collection}) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'while-loop',
    label: 'While loop',
    description: 'Runs while the condition stays true.',
    category: 'Control Flow',
    type: 'while',
    template: 'while (${condition}) {\n  ${body}\n}',
    count: -1
  },
  {
    id: 'strict-equality',
    label: 'Strict equality',
    description: 'Compares two values without coercion.',
    category: 'Operators',
    type: 'operator',
    template: '${left} === ${right}',
    count: -1
  },
  {
    id: 'logical-and',
    label: 'Logical AND',
    description: 'Combines two expressions and returns true only if both are truthy.',
    category: 'Operators',
    type: 'operator',
    template: '${left} && ${right}',
    count: -1
  },
  {
    id: 'string-literal',
    label: 'String literal',
    description: 'Represents plain text.',
    category: 'Values',
    type: 'literal',
    template: '\'${text}\'',
    count: -1
  },
  {
    id: 'number-literal',
    label: 'Number literal',
    description: 'Represents numeric values.',
    category: 'Values',
    type: 'literal',
    template: '${number}',
    count: -1
  },
  {
    id: 'import-statement',
    label: 'Import statement',
    description: 'Brings named exports from another module.',
    category: 'Values',
    type: 'import',
    template: 'import { ${exportName} } from \'${module}\';',
    count: -1
  },
  {
    id: 'export-statement',
    label: 'Export statement',
    description: 'Exports a binding from the current module.',
    category: 'Values',
    type: 'export',
    template: 'export { ${name} };',
    count: -1
  }
];

