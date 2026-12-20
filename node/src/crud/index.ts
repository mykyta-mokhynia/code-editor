// User CRUD
export { getUserUpsertQuery } from './user/user_crud';

// Course CRUD
export { getCourseUpsertQuery } from './course/course_crud';
export { getCourseLangUpsertQuery } from './course/course_lang_crud';
export { getUserCourseUpsertQuery } from './course/user_course_crud';

// Section CRUD
export { getSectionUpsertQuery } from './section/section_crud';
export { getSectionLangUpsertQuery } from './section/section_lang_crud';

// Level CRUD
export { getLevelUpsertQuery } from './level/level_crud';
export { getLevelLangUpsertQuery } from './level/level_lang_crud';
export { getUserLevelUpsertQuery } from './level/user_level_crud';

// Sub-Level CRUD
export { getSubLevelUpsertQuery } from './sub-level/sub_level_crud';
export { getSubLevelLangUpsertQuery } from './sub-level/sub_level_lang_crud';
export { getSubLevelDataUpsertQuery } from './sub-level/sub_level_data_crud'; 