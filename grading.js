/**
 * NSUT Grading Engine
 * Implements official NSUT Ordinance rules (Sections 9.1 - 9.6):
 * - Table 4: Normalized Score (NS) Relative Grading (Class Strength > 30)
 * - Section 9.3: NS rounded to two decimal places
 * - Section 9.4: Grade Moderation rules (a)-(e)
 * - Table 5: Absolute Grading (Class Strength <= 30 or fallback)
 * - Section 9.6: F, FD, Ab, W, and Audit course semantics
 */

(function (global) {
  'use strict';

  const GRADES = [
  { grade: 'O', gp: 10, label: 'Outstanding', nsRange: '> 1.50', absRange: '90 – 100', color: '#0f766e', bg: 'rgba(15, 118, 110, 0.12)' },
  { grade: 'A+', gp: 9, label: 'Excellent', nsRange: '1.01 – 1.50', absRange: '81 – < 90', color: '#0369a1', bg: 'rgba(3, 105, 161, 0.12)' },
  { grade: 'A', gp: 8, label: 'Very Good', nsRange: '0.51 – 1.00', absRange: '72 – < 81', color: '#2563eb', bg: 'rgba(37, 99, 235, 0.12)' },
  { grade: 'B+', gp: 7, label: 'Good', nsRange: '0.01 – 0.50', absRange: '63 – < 72', color: '#4f46e5', bg: 'rgba(79, 70, 229, 0.12)' },
  { grade: 'B', gp: 6, label: 'Above Average', nsRange: '-0.49 – 0.00', absRange: '54 – < 63', color: '#7c3aed', bg: 'rgba(124, 58, 237, 0.12)' },
  { grade: 'C', gp: 5, label: 'Average', nsRange: '-0.99 – -0.50', absRange: '45 – < 54', color: '#b45309', bg: 'rgba(180, 83, 9, 0.12)' },
  { grade: 'D', gp: 4, label: 'Pass', nsRange: '-1.49 – -1.00', absRange: '35 – < 45', color: '#c2410c', bg: 'rgba(194, 65, 12, 0.12)' },
  { grade: 'F', gp: 0, label: 'Fail', nsRange: '≤ -1.50', absRange: '< 35', color: '#b91c1c', bg: 'rgba(185, 28, 28, 0.12)' },
];

  const SPECIAL_GRADES = [
  { grade: 'FD', gp: 0, label: 'Fail (Shortage of Attendance)', countsInGpa: true, isFail: true, color: '#991b1b', bg: 'rgba(153, 27, 27, 0.12)' },
  { grade: 'Ab', gp: 0, label: 'Absent (Fail)', countsInGpa: true, isFail: true, color: '#991b1b', bg: 'rgba(153, 27, 27, 0.12)' },
  { grade: 'W', gp: null, label: 'Withdrawn (Excluded)', countsInGpa: false, isFail: false, color: '#475569', bg: 'rgba(71, 85, 105, 0.14)' },
];

// Rank from lowest (0 = F) to highest (7 = O)
  const GRADE_RANK = { F: 0, D: 1, C: 2, B: 3, 'B+': 4, A: 5, 'A+': 6, O: 7 };
  const RANK_TO_GRADE = ['F', 'D', 'C', 'B', 'B+', 'A', 'A+', 'O'];

  function getGradeInfo(grade) {
  return (
    GRADES.find((g) => g.grade === grade) ||
    SPECIAL_GRADES.find((g) => g.grade === grade) ||
    GRADES[GRADES.length - 1]
  );
}

/**
 * Round to 2 decimal places half away from zero (per Section 9.3).
 */
  function round2(value) {
  if (!Number.isFinite(value)) return NaN;
  const sign = value < 0 ? -1 : 1;
  const rounded = sign * (Math.round((Math.abs(value) + 1e-12) * 100) / 100);
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Table 4: Grade allocation from rounded Normalized Score (NS).
 */
  function gradeFromNS(rawNS) {
  const ns = round2(rawNS);
  if (!Number.isFinite(ns)) return { ns: NaN, grade: 'F', gp: 0 };
  let grade = 'F';
  if (ns > 1.5) grade = 'O';
  else if (ns > 1.0) grade = 'A+';
  else if (ns > 0.5) grade = 'A';
  else if (ns > 0.0) grade = 'B+';
  else if (ns > -0.5) grade = 'B';
  else if (ns > -1.0) grade = 'C';
  else if (ns > -1.5) grade = 'D';
  else grade = 'F';

  return { ns, grade, gp: getGradeInfo(grade).gp };
}

/**
 * Table 5: Absolute marks grading (Class Strength <= 30 or Section 9.4(e) fallback).
 */
  function gradeFromAbsolute(marks) {
  const m = Number(marks);
  let grade = 'F';
  if (m >= 90) grade = 'O';
  else if (m >= 81) grade = 'A+';
  else if (m >= 72) grade = 'A';
  else if (m >= 63) grade = 'B+';
  else if (m >= 54) grade = 'B';
  else if (m >= 45) grade = 'C';
  else if (m >= 35) grade = 'D';
  else grade = 'F';

  return { grade, gp: getGradeInfo(grade).gp };
}

/**
 * Apply Section 9.4 moderation rules (a)-(d) on a relative Table 4 grade.
 */
  function applyModeration(marks, baseGrade) {
  let grade = baseGrade;
  const rulesTriggered = [];

  // 9.4(d): No student can be awarded less than 'O' if > 95% aggregate marks
  if (marks > 95 && GRADE_RANK[grade] < GRADE_RANK.O) {
    grade = 'O';
    rulesTriggered.push({
      code: '9.4(d)',
      type: 'boost',
      text: `Marks > 95% (${marks}): floored to O`,
    });
  }

  // 9.4(b): No student can be awarded 'O' without at least 85% aggregate marks
  if (marks < 85 && grade === 'O') {
    grade = 'A+';
    rulesTriggered.push({
      code: '9.4(b)',
      type: 'cap',
      text: `Marks < 85% (${marks}): O capped to A+`,
    });
  }

  // 9.4(a): No student can be awarded 'D' or better without at least 30% aggregate marks
  if (marks < 30 && GRADE_RANK[grade] >= GRADE_RANK.D) {
    grade = 'F';
    rulesTriggered.push({
      code: '9.4(a)',
      type: 'cap',
      text: `Marks < 30% (${marks}): capped to F`,
    });
  }

  // 9.4(c): No student can be awarded less than 'D' if > 40% aggregate marks
  if (marks > 40 && GRADE_RANK[grade] < GRADE_RANK.D) {
    grade = 'D';
    rulesTriggered.push({
      code: '9.4(c)',
      type: 'boost',
      text: `Marks > 40% (${marks}): floored to D`,
    });
  }

  return { grade, gp: getGradeInfo(grade).gp, rulesTriggered };
}

/**
 * Evaluate a single course under NSUT rules.
 *
 * course: {
 *   mode: 'auto' | 'relative' | 'absolute' | 'manual',
 *   marks: number (0..100),
 *   mean: number (0..100),
 *   sd: number (>= 0),
 *   classStrength: number (>= 1),
 *   credits: number (>= 0),
 *   manualGrade: string,
 *   isAudit: boolean,
 * }
 */
  function evaluateCourse(course, options = { applyModeration: true }) {
  const credits = Math.max(0, Number(course.credits) || 0);
  const isAudit = Boolean(course.isAudit);

  // Manual grade override mode
  if (course.mode === 'manual') {
    const info = getGradeInfo(course.manualGrade || 'O');
    const isWithdrawn = info.grade === 'W';
    const isFail = info.grade === 'F' || info.grade === 'FD' || info.grade === 'Ab';
    const countsInGpa = !isAudit && !isWithdrawn && credits > 0;
    return {
      effectiveMode: 'manual',
      nsRaw: null,
      ns: null,
      baseGrade: info.grade,
      grade: info.grade,
      gp: countsInGpa ? info.gp : info.gp,
      creditPoints: countsInGpa ? credits * info.gp : 0,
      earnedCredits: !isAudit && !isWithdrawn && !isFail ? credits : 0,
      countedCredits: countsInGpa ? credits : 0,
      countsInGpa,
      isAudit,
      isWithdrawn,
      isFail,
      rulesTriggered: [],
      note: isAudit
        ? 'Audit/FE course — excluded from SGPA/CGPA (9.6d)'
        : isWithdrawn
          ? 'Withdrawn course — excluded from SGPA/CGPA (9.6c)'
          : null,
    };
  }

  const marks = clamp(Number(course.marks), 0, 100);
  const mean = clamp(Number(course.mean), 0, 100);
  const sd = Math.max(0, Number(course.sd) || 0);
  const classStrength = Math.max(1, Math.round(Number(course.classStrength) || 1));

  const useRelative =
    course.mode === 'relative' || (course.mode === 'auto' && classStrength > 30);

  if (useRelative && sd > 0) {
    const nsRaw = (marks - mean) / sd;
    const { ns, grade: baseGrade } = gradeFromNS(nsRaw);

    let finalGrade = baseGrade;
    let rulesTriggered = [];

    if (options.applyModeration) {
      const mod = applyModeration(marks, baseGrade);
      finalGrade = mod.grade;
      rulesTriggered = mod.rulesTriggered;
    }

    const info = getGradeInfo(finalGrade);
    const isFail = finalGrade === 'F';
    const countsInGpa = !isAudit && credits > 0;

    return {
      effectiveMode: 'relative',
      nsRaw,
      ns,
      baseGrade,
      grade: finalGrade,
      gp: info.gp,
      creditPoints: countsInGpa ? credits * info.gp : 0,
      earnedCredits: !isAudit && !isFail ? credits : 0,
      countedCredits: countsInGpa ? credits : 0,
      countsInGpa,
      isAudit,
      isWithdrawn: false,
      isFail,
      rulesTriggered,
      note: isAudit
        ? 'Audit/FE course — excluded from SGPA/CGPA (9.6d)'
        : classStrength <= 30
          ? 'Relative mode forced manually (normally ≤ 30 uses Table 5)'
          : null,
    };
  }

  // Absolute grading (Class Strength <= 30, forced absolute, or fallback when sd === 0)
  const fallbackDueToSd = useRelative && sd <= 0;
  const { grade, gp } = gradeFromAbsolute(marks);
  const isFail = grade === 'F';
  const countsInGpa = !isAudit && credits > 0;

  return {
    effectiveMode: 'absolute',
    nsRaw: null,
    ns: null,
    baseGrade: grade,
    grade,
    gp,
    creditPoints: countsInGpa ? credits * gp : 0,
    earnedCredits: !isAudit && !isFail ? credits : 0,
    countedCredits: countsInGpa ? credits : 0,
    countsInGpa,
    isAudit,
    isWithdrawn: false,
    isFail,
    rulesTriggered: fallbackDueToSd
      ? [{ code: '9.4(e)', type: 'fallback', text: 'σ = 0: fallback to Absolute Grading (Table 5)' }]
      : [],
    note: isAudit
      ? 'Audit/FE course — excluded from SGPA/CGPA (9.6d)'
      : fallbackDueToSd
        ? 'Standard deviation is 0 — fell back to Table 5 per Section 9.4(e).'
        : classStrength <= 30
          ? 'Class strength ≤ 30 — Table 5 Absolute Grading applies (9.5).'
          : 'Absolute mode selected manually (Table 5).',
  };
}

/**
 * Compute aggregate SGPA metrics from a list of courses.
 */
  function computeSemesterSummary(courses, options = { applyModeration: true }) {
  let totalCountedCredits = 0;
  let totalEarnedCredits = 0;
  let totalCreditPoints = 0;
  let weightedMarksSum = 0;
  let marksCreditsSum = 0;
  let auditCount = 0;
  let withdrawnCount = 0;
  let failCount = 0;
  let moderatedCount = 0;

  const evaluated = courses.map((course) => {
    const res = evaluateCourse(course, options);
    totalCountedCredits += res.countedCredits;
    totalEarnedCredits += res.earnedCredits;
    totalCreditPoints += res.creditPoints;
    if (res.isAudit) auditCount += 1;
    if (res.isWithdrawn) withdrawnCount += 1;
    if (res.isFail) failCount += 1;
    if (res.rulesTriggered.length > 0) moderatedCount += 1;
    if (res.countsInGpa && res.effectiveMode !== 'manual' && Number.isFinite(Number(course.marks))) {
      weightedMarksSum += clamp(Number(course.marks), 0, 100) * res.countedCredits;
      marksCreditsSum += res.countedCredits;
    }
    return { course, result: res };
  });

  const sgpa = totalCountedCredits > 0 ? totalCreditPoints / totalCountedCredits : null;
  const avgMarks = marksCreditsSum > 0 ? weightedMarksSum / marksCreditsSum : null;

  return {
    evaluated,
    sgpa,
    totalCountedCredits,
    totalEarnedCredits,
    totalCreditPoints,
    avgMarks,
    auditCount,
    withdrawnCount,
    failCount,
    moderatedCount,
  };
}

/**
 * Compute cumulative CGPA from an array of semester objects { sgpa, credits }.
 */
  function computeCGPA(semesters) {
  let totalCredits = 0;
  let totalPoints = 0;
  const trend = [];

  for (const sem of semesters) {
    const cr = Math.max(0, Number(sem.credits) || 0);
    const sg = Number(sem.sgpa);
    if (cr > 0 && Number.isFinite(sg) && sg >= 0 && sg <= 10) {
      totalCredits += cr;
      totalPoints += sg * cr;
      trend.push({
        name: sem.name,
        credits: cr,
        sgpa: sg,
        cgpa: totalPoints / totalCredits,
      });
    }
  }

  return {
    cgpa: totalCredits > 0 ? totalPoints / totalCredits : null,
    totalCredits,
    totalPoints,
    trend,
  };
}

/**
 * Build the reverse "Marks Required for Each Grade" ladder for a given class setup.
 * Evaluates exact 0.5-mark increments (and integer marks first) using evaluateCourse
 * so 9.3 rounding and 9.4 moderation rules match the main calculator 100%.
 */
  function buildMarksLadder({ mean, sd, classStrength, applyModeration: useMod = true }) {
  const results = [];
  const cs = Math.max(1, Math.round(Number(classStrength) || 1));
  const useRelative = cs > 30 && Number(sd) > 0;

  // Sweep marks from 0 to 100 in 0.5 steps to find exact minimum mark for each grade
  const achievedMap = new Map();
  for (let step = 0; step <= 200; step += 1) {
    const m = step / 2;
    const ev = evaluateCourse(
      { mode: 'auto', marks: m, mean, sd, classStrength: cs, credits: 4 },
      { applyModeration: useMod }
    );
    const rank = GRADE_RANK[ev.grade];
    // For every grade <= achieved rank, record first (lowest) mark if not set
    for (let r = rank; r >= 0; r -= 1) {
      const g = RANK_TO_GRADE[r];
      if (!achievedMap.has(g)) {
        achievedMap.set(g, { minMarks: m, nsAtMin: ev.ns, actualGrade: ev.grade, rules: ev.rulesTriggered });
      }
    }
  }

  for (const gObj of GRADES) {
    if (gObj.grade === 'F') continue;
    const entry = achievedMap.get(gObj.grade);
    results.push({
      ...gObj,
      minMarks: entry ? entry.minMarks : null,
      nsAtMin: entry ? entry.nsAtMin : null,
      actualGrade: entry ? entry.actualGrade : null,
      rules: entry ? entry.rules : [],
      reachable: Boolean(entry),
      skipped: entry ? entry.actualGrade !== gObj.grade : false,
      mode: useRelative ? 'relative' : 'absolute',
    });
  }

  return results;
}

  function clamp(val, min, max) {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, val));
}

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    return Number(val).toFixed(decimals);
  }

  global.NSUTGrading = {
    GRADES,
    SPECIAL_GRADES,
    GRADE_RANK,
    RANK_TO_GRADE,
    getGradeInfo,
    round2,
    gradeFromNS,
    gradeFromAbsolute,
    applyModeration,
    evaluateCourse,
    computeSemesterSummary,
    computeCGPA,
    buildMarksLadder,
    clamp,
    formatNum,
  };
})(typeof window !== 'undefined' ? window : globalThis);
