import { HtmlAvailableData } from './html-available-data';
import { CssAvailableData } from './css-available-data';
import { JsAvailableData } from './js-available-data';

export * from './html-available-data';
export * from './css-available-data';
export * from './js-available-data';

// Union type for all available data types
export type AllLangAvailableData = HtmlAvailableData | CssAvailableData | JsAvailableData;