import { CssDataComplete } from "./languages-user-data/css-user-data.model";
import { HtmlDataComplete } from "./languages-user-data/html-user-data.model";

export interface Languages {
    html?: HtmlDataComplete;
    css?: CssDataComplete;
    js?: string;
    cpp?: string;
    java?: string;
}
export interface Level {
    content: string;
    languages?: Languages;
}
