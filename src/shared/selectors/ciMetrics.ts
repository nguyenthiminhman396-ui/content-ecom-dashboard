import type {
  CiCategory,
  CiCheck,
  CiFinding,
  CiOpportunity,
  CiSeverity,
  CiTask,
  TodoPriority,
  WeeklyCiSummary,
} from '../types/index.ts';

/**
 * Bộ tính số liệu Content Intelligence dùng chung cho:
 *  - Tab Báo cáo trong Content Intelligence (Ngày / Tuần / Tháng / Quý)
 *  - Báo cáo tuần (ReportsPage, WeeklyReportViewer, weeklyAIContext)
 *  - Báo cáo tháng / quý (MonthlyQuarterlyReportPage, aiService)
 *
 * Module thuần (không import React/store) để test trực tiếp bằng `node --test`.
 */

export interface CiDataset {
  ciChecks: CiCheck[];
  ciFindings: CiFinding[];
  ciTasks: CiTask[];
  ciOpportunities: CiOpportunity[];
}

export interface CiScoreBreakdown {
  medical_accuracy: number;
  reader_intent: number;
  completeness: number;
  evidence_quality: number;
  editorial_quality: number;
  actionability: number;
}

export interface CiPeriodMetrics {
  hasData: boolean;
  qcCount: number;
  recheckCount: number;
  prevQcCount: number;
  qcDelta: number | null;
  avgScore: number | null;
  scoredCount: number;
  prevAvgScore: number | null;
  /** Chênh lệch điểm trung bình so với kỳ trước (điểm) */
  scoreDelta: number | null;
  scoreBreakdown: CiScoreBreakdown | null;
  findingsTotal: number;
  severity: Record<CiSeverity, number>;
  criticalCount: number;
  byCategory: { category: CiCategory; count: number }[];
  reviewedCount: number;
  confirmedCount: number;
  confirmRate: number | null;
  pendingUrgentAll: number;
  medicalOpenAll: number;
  tasks: {
    assigned: number;
    submitted: number;
    accepted: number;
    openAll: number;
    overdueAll: number;
  };
  recheck: {
    resolved: number;
    unresolved: number;
    unableToVerify: number;
    fresh: number;
    fixRate: number | null;
  };
  worstArticles: { url: string; title: string; criticalCount: number; totalFindings: number }[];
  opportunities: {
    total: number;
    newArticles: number;
    expandArticles: number;
    highPriority: number;
    approved: number;
    assigned: number;
    doneInPeriod: number;
    skipped: number;
    pendingAll: number;
    byCompetitor: { name: string; count: number }[];
    topNext: {
      id: string;
      topic: string;
      type: 'new_article' | 'expand_article';
      priority: TodoPriority;
      competitor?: string;
    }[];
  };
}

export interface CiPeriodRange {
  from: string;
  to: string;
  prevFrom?: string;
  prevTo?: string;
  today?: string;
}

export function ciTodayVN(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function ciVnDay(iso?: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  if (/^\d{4}-\d{2}-\d{2}[T ]/.test(iso) && iso.endsWith('+07:00')) return iso.slice(0, 10);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function ciAddDays(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function ciMondayOf(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  return ciAddDays(ymd, -((d.getUTCDay() + 6) % 7));
}

export function ciLastDayOfMonth(ym: string): string {
  const [y, mo] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10);
}

/** Chuyển danh sách tháng ['2026-10', '2026-11', '2026-12'] thành khoảng [from, to] */
export function ciMonthsBounds(months: string[]): { from: string; to: string } {
  if (!months.length) {
    const t = ciTodayVN();
    return { from: t, to: t };
  }
  const sorted = [...months].sort();
  return { from: `${sorted[0]}-01`, to: ciLastDayOfMonth(sorted[sorted.length - 1]) };
}

/** Khoảng tuần [Thứ 2, Chủ nhật] + tuần trước (tự chuẩn hoá nếu khoá tuần cũ lệch Chủ nhật) */
export function ciWeekBounds(weekStart: string): { from: string; to: string; prevFrom: string; prevTo: string } {
  const d = new Date(`${weekStart}T00:00:00Z`);
  const wd = d.getUTCDay();
  const monday = wd === 1 ? weekStart : ciAddDays(weekStart, wd === 0 ? 1 : 1 - wd);
  return {
    from: monday,
    to: ciAddDays(monday, 6),
    prevFrom: ciAddDays(monday, -7),
    prevTo: ciAddDays(monday, -1),
  };
}

const PRIORITY_ORDER: Record<TodoPriority, number> = { high: 0, medium: 1, low: 2 };

export function computeCiPeriodMetrics(data: CiDataset, range: CiPeriodRange): CiPeriodMetrics {
  const { ciChecks, ciFindings, ciTasks, ciOpportunities } = data;
  const { from, to, prevFrom, prevTo } = range;
  const today = range.today || ciTodayVN();

  const inRange = (iso?: string) => {
    const d = ciVnDay(iso);
    return !!d && d >= from && d <= to;
  };
  const inPrev = (iso?: string) => {
    if (!prevFrom || !prevTo) return false;
    const d = ciVnDay(iso);
    return !!d && d >= prevFrom && d <= prevTo;
  };

  const checks = ciChecks.filter(c => inRange(c.checkedAt));
  const qc = checks.filter(c => c.type === 'qc');
  const recheckChecks = checks.filter(c => c.type === 'recheck');
  const scored = qc.filter(c => c.scores != null);
  const avgScore = scored.length
    ? Math.round(scored.reduce((s, c) => s + (c.scores?.total || 0), 0) / scored.length)
    : null;

  const prevQc = prevFrom && prevTo ? ciChecks.filter(c => c.type === 'qc' && inPrev(c.checkedAt)) : [];
  const prevScored = prevQc.filter(c => c.scores != null);
  const prevAvgScore = prevScored.length
    ? Math.round(prevScored.reduce((s, c) => s + (c.scores?.total || 0), 0) / prevScored.length)
    : null;

  const qcDelta = prevQc.length > 0 ? Math.round(((qc.length - prevQc.length) / prevQc.length) * 100) : null;
  const scoreDelta = avgScore !== null && prevAvgScore !== null ? avgScore - prevAvgScore : null;

  const scoreBreakdown: CiScoreBreakdown | null = scored.length
    ? {
        medical_accuracy: Math.round((scored.reduce((s, c) => s + (c.scores?.medical_accuracy || 0), 0) / scored.length) * 10) / 10,
        reader_intent: Math.round((scored.reduce((s, c) => s + (c.scores?.reader_intent || 0), 0) / scored.length) * 10) / 10,
        completeness: Math.round((scored.reduce((s, c) => s + (c.scores?.completeness || 0), 0) / scored.length) * 10) / 10,
        evidence_quality: Math.round((scored.reduce((s, c) => s + (c.scores?.evidence_quality || 0), 0) / scored.length) * 10) / 10,
        editorial_quality: Math.round((scored.reduce((s, c) => s + (c.scores?.editorial_quality || 0), 0) / scored.length) * 10) / 10,
        actionability: Math.round((scored.reduce((s, c) => s + (c.scores?.actionability || 0), 0) / scored.length) * 10) / 10,
      }
    : null;

  const checkIds = new Set(checks.map(c => c.id));
  const findings = ciFindings.filter(f => checkIds.has(f.checkId));
  const severity: Record<CiSeverity, number> = { P0: 0, P1: 0, P2: 0, P3: 0 };
  const catMap = new Map<CiCategory, number>();
  findings.forEach(f => {
    severity[f.severity]++;
    catMap.set(f.category, (catMap.get(f.category) || 0) + 1);
  });
  const byCategory = Array.from(catMap.entries())
    .map(([category, count]) => ({ category, count }))
    .sort((a, b) => b.count - a.count);

  const reviewed = ciFindings.filter(f => inRange(f.reviewedAt));
  const confirmedCount = reviewed.filter(f => f.decision === 'confirmed').length;
  const confirmRate = reviewed.length > 0 ? Math.round((confirmedCount / reviewed.length) * 100) : null;

  const pendingUrgentAll = ciFindings.filter(f => f.decision === 'pending' && (f.severity === 'P0' || f.severity === 'P1')).length;
  const medicalOpenAll = ciFindings.filter(
    f => f.category === 'medical_verification' && f.status !== 'resolved' && f.status !== 'rejected' && f.decision !== 'rejected'
  ).length;

  const articleMap = new Map<string, { url: string; title: string; criticalCount: number; totalFindings: number }>();
  findings.forEach(f => {
    const prev = articleMap.get(f.url) || { url: f.url, title: f.title, criticalCount: 0, totalFindings: 0 };
    prev.totalFindings++;
    if (f.severity === 'P0' || f.severity === 'P1') prev.criticalCount++;
    articleMap.set(f.url, prev);
  });
  const worstArticles = Array.from(articleMap.values())
    .filter(a => a.criticalCount > 0)
    .sort((a, b) => b.criticalCount - a.criticalCount || b.totalFindings - a.totalFindings)
    .slice(0, 5);

  const tasks = {
    assigned: ciTasks.filter(t => inRange(t.createdAt)).length,
    submitted: ciTasks.filter(t => inRange(t.submittedAt)).length,
    accepted: ciTasks.filter(t => t.history.some(h => h.action === 'Đã nghiệm thu' && inRange(h.at))).length,
    openAll: ciTasks.filter(t => t.status === 'assigned' || t.status === 'changes_requested').length,
    overdueAll: ciTasks.filter(t => (t.status === 'assigned' || t.status === 'changes_requested') && !!t.dueDate && t.dueDate < today).length,
  };

  const rechecks = ciTasks.filter(t => t.recheck && inRange(t.recheck.importedAt)).map(t => t.recheck!);
  const resolved = rechecks.reduce((s, r) => s + r.resolved.length, 0);
  const unresolved = rechecks.reduce((s, r) => s + r.unresolved.length, 0);
  const unableToVerify = rechecks.reduce((s, r) => s + r.unableToVerify.length, 0);
  const fresh = rechecks.reduce((s, r) => s + r.newFindingIds.length, 0);
  const fixRate = resolved + unresolved > 0 ? Math.round((resolved / (resolved + unresolved)) * 100) : null;

  const oppsInRange = ciOpportunities.filter(o => inRange(o.checkedAt));
  const compMap = new Map<string, number>();
  oppsInRange.forEach(o => {
    const name = o.competitor || 'Khác';
    compMap.set(name, (compMap.get(name) || 0) + 1);
  });
  const byCompetitor = Array.from(compMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const oppDoneInPeriod = ciTasks.filter(
    t => t.opportunityId && t.history.some(h => h.action === 'Đã nghiệm thu' && inRange(h.at))
  ).length;

  const topNext = ciOpportunities
    .filter(o => o.status === 'pending' || o.status === 'approved')
    .sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || b.importedAt.localeCompare(a.importedAt))
    .slice(0, 5)
    .map(o => ({ id: o.id, topic: o.topic, type: o.type, priority: o.priority, competitor: o.competitor }));

  const opportunities = {
    total: oppsInRange.length,
    newArticles: oppsInRange.filter(o => o.type === 'new_article').length,
    expandArticles: oppsInRange.filter(o => o.type === 'expand_article').length,
    highPriority: oppsInRange.filter(o => o.priority === 'high').length,
    approved: oppsInRange.filter(o => o.status === 'approved').length,
    assigned: oppsInRange.filter(o => o.status === 'assigned').length,
    doneInPeriod: oppDoneInPeriod,
    skipped: oppsInRange.filter(o => o.status === 'skipped').length,
    pendingAll: ciOpportunities.filter(o => o.status === 'pending').length,
    byCompetitor,
    topNext,
  };

  const hasData =
    checks.length > 0 ||
    findings.length > 0 ||
    tasks.assigned > 0 ||
    tasks.submitted > 0 ||
    tasks.accepted > 0 ||
    opportunities.total > 0 ||
    opportunities.doneInPeriod > 0;

  return {
    hasData,
    qcCount: qc.length,
    recheckCount: recheckChecks.length,
    prevQcCount: prevQc.length,
    qcDelta,
    avgScore,
    scoredCount: scored.length,
    prevAvgScore,
    scoreDelta,
    scoreBreakdown,
    findingsTotal: findings.length,
    severity,
    criticalCount: severity.P0 + severity.P1,
    byCategory,
    reviewedCount: reviewed.length,
    confirmedCount,
    confirmRate,
    pendingUrgentAll,
    medicalOpenAll,
    tasks,
    recheck: { resolved, unresolved, unableToVerify, fresh, fixRate },
    worstArticles,
    opportunities,
  };
}

/** Chuyển sang snapshot gọn để lưu trong WeeklyReport (hỗ trợ share link & chốt báo cáo). */
export function toWeeklyCiSummary(m: CiPeriodMetrics): WeeklyCiSummary {
  return {
    qcCount: m.qcCount,
    recheckCount: m.recheckCount,
    avgScore: m.avgScore,
    findingsTotal: m.findingsTotal,
    p0Count: m.severity.P0,
    p1Count: m.severity.P1,
    p2Count: m.severity.P2,
    p3Count: m.severity.P3,
    medicalOpen: m.medicalOpenAll,
    tasksAssigned: m.tasks.assigned,
    tasksAccepted: m.tasks.accepted,
    recheckResolved: m.recheck.resolved,
    recheckUnresolved: m.recheck.unresolved,
    oppNew: m.opportunities.total,
    oppHigh: m.opportunities.highPriority,
    oppDone: m.opportunities.doneInPeriod,
    topWorstArticles: m.worstArticles.slice(0, 3).map(a => ({
      title: a.title,
      url: a.url,
      criticalCount: a.criticalCount,
    })),
    topOpportunities: m.opportunities.topNext.slice(0, 3).map(o => ({
      topic: o.topic,
      type: o.type,
      competitor: o.competitor,
      priority: o.priority,
    })),
  };
}
