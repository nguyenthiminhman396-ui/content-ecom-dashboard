import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  ciMonthsBounds,
  ciWeekBounds,
  computeCiPeriodMetrics,
  toWeeklyCiSummary,
  type CiDataset,
} from '../src/shared/selectors/ciMetrics.ts';
import { buildWeeklyReportContext } from '../src/features/reports/weeklyAIContext.ts';
import { buildContextString } from '../src/shared/services/aiService.ts';

const sampleDataset: CiDataset = {
  ciChecks: [
    {
      id: 'C1', key: 'u1|2026-11-03|qc', url: 'https://nhathuoclongchau.com.vn/a1', title: 'Bài 1',
      checkedAt: '2026-11-03T10:00+07:00', type: 'qc',
      scores: { medical_accuracy: 24, reader_intent: 20, completeness: 12, evidence_quality: 12, editorial_quality: 8, actionability: 4, total: 80 },
      source: 'chatgpt', importedBy: 'Lead', importedAt: '2026-11-03T10:05:00Z',
    },
    {
      id: 'C2', key: 'u2|2026-10-28|qc', url: 'https://nhathuoclongchau.com.vn/a2', title: 'Bài tuần trước',
      checkedAt: '2026-10-28', type: 'qc',
      scores: { medical_accuracy: 20, reader_intent: 18, completeness: 10, evidence_quality: 10, editorial_quality: 7, actionability: 3, total: 68 },
      source: 'chatgpt', importedBy: 'Lead', importedAt: '2026-10-28T10:00:00Z',
    },
  ],
  ciFindings: [
    {
      id: 'F1', key: 'k1', checkId: 'C1', url: 'https://nhathuoclongchau.com.vn/a1', title: 'Bài 1',
      severity: 'P1', category: 'medical_verification', location: 'Mục 2', rationale: 'Thiếu nguồn', suggestedAction: 'Bổ sung nguồn',
      evidenceUrls: [], decision: 'confirmed', reviewedBy: 'Lead', reviewedAt: '2026-11-04T09:00:00Z',
      status: 'open', createdAt: '2026-11-03T10:05:00Z',
    },
    {
      id: 'F2', key: 'k2', checkId: 'C1', url: 'https://nhathuoclongchau.com.vn/a1', title: 'Bài 1',
      severity: 'P2', category: 'quality_issue', location: 'Mở bài', rationale: 'Dài dòng', suggestedAction: 'Rút gọn',
      evidenceUrls: [], decision: 'pending', status: 'open', createdAt: '2026-11-03T10:05:00Z',
    },
  ],
  ciTasks: [
    {
      id: 'T1', todoId: 'TD1', url: 'https://nhathuoclongchau.com.vn/a1', title: 'Bài 1',
      kind: 'optimization', findingIds: ['F1'], ownerName: 'Lead', assigneeName: 'Mem A',
      priority: 'high', status: 'accepted',
      history: [{ at: '2026-11-05T10:00:00Z', by: 'Lead', action: 'Đã nghiệm thu' }],
      recheck: { checkId: 'C1', resolved: ['F1'], unresolved: [], unableToVerify: [], newFindingIds: [], importedAt: '2026-11-05T09:00:00Z' },
      createdAt: '2026-11-04T08:00:00Z', submittedAt: '2026-11-05T08:00:00Z',
    },
  ],
  ciOpportunities: [
    {
      id: 'O1', key: 'o1', checkedAt: '2026-11-04', topic: 'Chủ đề tim mạch', type: 'new_article',
      competitor: 'Vinmec', priority: 'high', evidenceUrls: [], status: 'pending',
      importedBy: 'Lead', importedAt: '2026-11-04T08:00:00Z',
    },
  ],
};

describe('ciMetrics — tổng hợp Content Intelligence theo kỳ', () => {
  test('tính đúng số liệu tuần và so sánh tuần trước', () => {
    const range = ciWeekBounds('2026-11-02');
    const m = computeCiPeriodMetrics(sampleDataset, { ...range, today: '2026-11-06' });
    assert.equal(m.hasData, true);
    assert.equal(m.qcCount, 1);
    assert.equal(m.prevQcCount, 1);
    assert.equal(m.avgScore, 80);
    assert.equal(m.prevAvgScore, 68);
    assert.equal(m.scoreDelta, 12);
    assert.equal(m.findingsTotal, 2);
    assert.equal(m.criticalCount, 1);
    assert.equal(m.severity.P1, 1);
    assert.equal(m.severity.P2, 1);
    assert.equal(m.confirmRate, 100);
    assert.equal(m.tasks.assigned, 1);
    assert.equal(m.tasks.accepted, 1);
    assert.equal(m.recheck.fixRate, 100);
    assert.equal(m.opportunities.total, 1);
    assert.equal(m.opportunities.highPriority, 1);
    assert.equal(m.opportunities.byCompetitor[0]?.name, 'Vinmec');
  });

  test('ciMonthsBounds tính đúng khoảng quý', () => {
    assert.deepEqual(ciMonthsBounds(['2026-10', '2026-11', '2026-12']), {
      from: '2026-10-01',
      to: '2026-12-31',
    });
  });

  test('toWeeklyCiSummary & tích hợp vào ngữ cảnh AI báo cáo tuần', () => {
    const m = computeCiPeriodMetrics(sampleDataset, ciWeekBounds('2026-11-02'));
    const snap = toWeeklyCiSummary(m);
    assert.equal(snap.qcCount, 1);
    assert.equal(snap.avgScore, 80);
    assert.equal(snap.p1Count, 1);
    assert.equal(snap.oppNew, 1);

    const ctx = buildWeeklyReportContext({
      submissions: [],
      weekStart: '2026-11-02',
      ci: sampleDataset,
    });
    assert.ok(ctx.ciSummary);
    const text = buildContextString(ctx);
    assert.match(text, /Content Intelligence/);
    assert.match(text, /Điểm QC trung bình: 80\/100 \(\+12 điểm so kỳ trước\)/);
    assert.match(text, /Vinmec: 1/);
  });
});
