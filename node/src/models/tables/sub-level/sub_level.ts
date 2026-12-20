export interface SubLevel {
    id: number;
    levelId: number;
    orderNum: number;
    includeTask?: boolean; // Флаг для включения/отключения task и code workspace
}