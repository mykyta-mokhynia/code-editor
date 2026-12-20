export interface Course {
    id: number;
    adminId: number;
    coverImage: string | null;
    difficulty: number | null;
    levelCount: number; // Count of published levels (is_active = 1) for users
    levelsCountAdmin: number; // Total count of all levels (including unpublished) for admin
    isPublished: boolean;
    createdAt: string;
}