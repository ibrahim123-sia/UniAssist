// Degree programs a student can register for, keyed by the code in their
// MAJU email (sp23bscs0178@maju.edu.pk -> bscs). Listings use the names to
// say which students a job or scholarship is for.
export const PROGRAM_CODES = {
  bscs: "BS Computer Science",
  bsai: "BS Artificial Intelligence",
  bsse: "BS Software Engineering",
  bsbc: "BS Business Computing",
};

export const STUDENT_PROGRAMS = Object.values(PROGRAM_CODES);
