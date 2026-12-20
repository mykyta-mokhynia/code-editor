export interface User {
    id: number;
    uid: string;
    email: string;
    nickname: string;
    lastLangId: number;
    iconId?: number;
    isAdmin: Boolean;
    theme?: 'light' | 'dark';
}