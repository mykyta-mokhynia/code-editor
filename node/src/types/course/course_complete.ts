import { Course, CourseLang, UserCourse } from "../../models/tables";
import { SectionComplete } from "../sections/section_complete";

export interface CourseComplete {
    course: Course;
    userCourse: UserCourse | null;
    courseLang: CourseLang[];
    sections: SectionComplete[];
}

/**
 * Упрощенная версия CourseComplete для админ-панели
 * Содержит только базовую информацию о курсе со всеми переводами
 * Без sections и userCourse (они загружаются отдельно при редактировании)
 */
export interface AdminCourseComplete {
    course: Course;
    courseLang: CourseLang[];
    sections: never[]; // Всегда пустой массив для админ-панели
}