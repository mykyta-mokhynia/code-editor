// models/languages-user-data/css-user-data.model.ts

/**
 * Complete structure of CSS data, similar to HtmlDataComplete.
 * Contains the CSS structure (cssUserData) and allowed rules (cssAllowData).
 */
export interface CssDataComplete {
  cssUserData?: CssUserData[];         // CSS rule tree — similar to htmlUserData[]
  cssAllowData?: CssAllowData[];       // Allowed CSS properties — similar to htmlAllowData[]
}

import { State } from '../common/state.interface';
import { ElementPermissions } from 'node/src/models/business/coding_languages/common/permissions';

/**
 * Represents a single CSS rule (e.g., .box { color: red; })
 * Similar to HtmlUserData
 */
export interface CssUserData extends State, ElementPermissions {
  id?: number;                        // ID for compatibility with test-code-editor
  selector: string;                   // Selector: .class, #id, p, div, etc.
  declarations?: CssDeclaration[];    // Properties inside the block: color, margin, etc.
  nestedRules?: CssUserData[];        // Nested rules (e.g., inside @media)
  atRuleType?: 'media' | 'keyframes' | 'supports' | 'font-face'; // Type of at-rule
  atRuleCondition?: string;           // @media or @supports condition, e.g., "(max-width: 600px)"
  keyframesName?: string;             // Name for @keyframes, if applicable
  fontFace?: Partial<FontFaceDescriptors>; // Properties for @font-face, if applicable
  comment?: string;                   // Optional comment above the rule
}

/**
 * Represents a single CSS declaration, e.g., color: red;
 * Similar to attributes inside HtmlUserData
 */
export interface CssDeclaration {
  property: string;                   // CSS property name, e.g., color
  value: string;                      // Property value, e.g., red
  important?: boolean;                // Whether it has !important
  comment?: string;                   // Optional inline comment
  canEdit?: boolean;                  // Whether the property is editable
  isVisible?: boolean;                // Whether the property is visible in the UI
}

/**
 * Allowed properties for a specific selector.
 * Similar to HtmlAllowData
 */
export interface CssAllowData {
  selector: string;                                // The selector this rule applies to
  allowedProperties: CssCurrentPropertyPermission[]; // List of allowed properties
}

/**
 * Permission control for a single CSS property inside cssAllowData.
 * Similar to HtmlCurrentTagAttribute
 */
export interface CssCurrentPropertyPermission {
  property: string;                   // Name of the CSS property
  canEdit: boolean;                   // Whether it can be edited
  isVisible: boolean;                 // Whether it is visible in the editor
}
