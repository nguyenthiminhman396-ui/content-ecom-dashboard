import { useMemo, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Clock, Compass, FileCheck2,
  ShieldAlert, Sparkles, Stethoscope, TrendingDown, TrendingUp,
} from 'lucide-react';
import { useAppStore } from '@/shared/store/appStore';
import type { CiSeverity } from '@/shared/types';
import {
  ciAddDays, ciLastDayOfMonth, ciMondayOf, ciTodayVN, computeCiPeriodMetrics,
} from '@/shared/selectors/ciMetrics';
import { mutedStyle, scoreColor } from './labels';
import { SeverityBadge, UrlLink } from './ui';

type ReportMode = 'day' | 'week' | 'month' | 'quarter';

const prevMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7);
};

const quarterBounds = (q: number, y: number) => {
  const startMo = String((q - 1) * 3 + 1).padStart(2, '0');
  const endMo = String(q * 3).padStart(2, '0');
  return { from: `${y}-${startMo}-01`, to: ciLastDayOfMonth(`${y}-${endMo}`) };
};

const fmtRange = (a: string, b: string) => {
  const f = (x: string) => x.split('-').reverse().join('/');
  return a === b ? f(a) : `${f(a)} → ${f(b)}`;
};

const SEV_COLOR: Record<CiSeverity, string> = {
  P0: '#991B1B',
  P1: '#EF4444',
  P2: '#F59E0B',
  P3: '#94A3B8',
};

const CRITERIA_META = [
  { key: 'medical_accuracy', label: 'Y khoa', max: 30 },
  { key: 'reader_intent', label: 'Ý định đọc', max: 25 },
  { key: 'completeness', label: 'Đầy đủ', max: 15 },
  { key: 'evidence_quality', label: 'Bằng chứng', max: 15 },
  { key: 'editorial_quality', label: 'Biên tập', max: 10 },
  { key: 'actionability', label: 'Hành động', max: 5 },
] as const;

function DeltaChip({ value, suffix = '%' }: { value: number | null; suffix?: string }) {
  if (value === null) return null;
  if (value === 0) return <span style={{ fontSize: '0.72rem', color: 'var(--text-tertiary)', fontWeight: 600 }}>0{suffix}</span>;
  const up = value > 0;
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 2, fontSize: '0.72rem', fontWeight: 700,
      color: up ? '#059669' : '#DC2626',
      background: up ? '#ECFDF5' : '#FEF2F2',
      padding: '1px 6px', borderRadius: 999,
    }}>
      {up ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
      {up ? '+' : ''}{value}{suffix}
    </span>
  );
}

/** Báo cáo Content Intelligence trực quan, ngắn gọn theo Ngày / Tuần / Tháng / Quý. */
export default function ReportsTab() {
  const { ciChecks, ciFindings, ciTasks, ciOpportunities } = useAppStore();
  const today = ciTodayVN();
  const curYear = Number(today.slice(0, 4));
  const curQuarter = Math.ceil(Number(today.slice(5, 7)) / 3);

  const [mode, setMode] = useState<ReportMode>('week');
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState(ciMondayOf(today));
  const [month, setMonth] = useState(today.slice(0, 7));
  const [quarter, setQuarter] = useState(curQuarter);
  const [year, setYear] = useState(curYear);
  const [focusList, setFocusList] = useState<'worst' | 'opps'>('worst');

  const range = useMemo(() => {
    if (mode === 'day') {
      const p = ciAddDays(day, -1);
      return { from: day, to: day, prevFrom: p, prevTo: p };
    }
    if (mode === 'week') {
      return { from: week, to: ciAddDays(week, 6), prevFrom: ciAddDays(week, -7), prevTo: ciAddDays(week, -1) };
    }
    if (mode === 'month') {
      const pm = prevMonth(month);
      return { from: `${month}-01`, to: ciLastDayOfMonth(month), prevFrom: `${pm}-01`, prevTo: ciLastDayOfMonth(pm) };
    }
    const cur = quarterBounds(quarter, year);
    const pq = quarter === 1 ? 4 : quarter - 1;
    const py = quarter === 1 ? year - 1 : year;
    const prev = quarterBounds(pq, py);
    return { from: cur.from, to: cur.to, prevFrom: prev.from, prevTo: prev.to };
  }, [mode, day, week, month, quarter, year]);

  const m = useMemo(
    () => computeCiPeriodMetrics({ ciChecks, ciFindings, ciTasks, ciOpportunities }, range),
    [ciChecks, ciFindings, ciTasks, ciOpportunities, range],
  );

  const alerts: { icon: React.ReactNode; text: string; bg: string; color: string; border: string }[] = [];
  if (m.pendingUrgentAll > 0) {
    alerts.push({
      icon: <ShieldAlert size={13} />, text: `${m.pendingUrgentAll} lỗi P0/P1 chờ duyệt`,
      bg: '#FEF2F2', color: '#B91C1C', border: '#FECACA',
    });
  }
  if (m.medicalOpenAll > 0) {
    alerts.push({
      icon: <Stethoscope size={13} />, text: `${m.medicalOpenAll} vấn đề y khoa chưa xử lý`,
      bg: '#FFFBEB', color: '#B45309', border: '#FDE68A',
    });
  }
  if (m.tasks.overdueAll > 0) {
    alerts.push({
      icon: <Clock size={13} />, text: `${m.tasks.overdueAll}/${m.tasks.openAll} task quá hạn`,
      bg: '#FFF1F2', color: '#BE123C', border: '#FECDD3',
    });
  }
  if (m.opportunities.pendingAll > 0) {
    alerts.push({
      icon: <Compass size={13} />, text: `${m.opportunities.pendingAll} cơ hội chờ duyệt`,
      bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE',
    });
  }

  const maxComp = Math.max(...m.opportunities.byCompetitor.map(x => x.count), 1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Thanh chọn kỳ gọn */}
      <div className="card" style={{ padding: '10px 14px', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', borderRadius: 8, border: '1px solid var(--border-light)', overflow: 'hidden' }}>
          {([
            ['day', 'Ngày'],
            ['week', 'Tuần'],
            ['month', 'Tháng'],
            ['quarter', 'Quý'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${mode === id ? 'btn-primary' : 'btn-ghost'}`}
              style={{ borderRadius: 0, border: 'none' }}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'day' && (
          <input className="form-input" type="date" style={{ width: 'auto' }} value={day} onChange={e => e.target.value && setDay(e.target.value)} />
        )}
        {mode === 'week' && (
          <input className="form-input" type="date" style={{ width: 'auto' }} value={week} onChange={e => e.target.value && setWeek(ciMondayOf(e.target.value))} />
        )}
        {mode === 'month' && (
          <input className="form-input" type="month" style={{ width: 'auto' }} value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        )}
        {mode === 'quarter' && (
          <div style={{ display: 'inline-flex', gap: 6 }}>
            <select className="form-select" style={{ width: 'auto' }} value={quarter} onChange={e => setQuarter(Number(e.target.value))}>
              {[1, 2, 3, 4].map(q => <option key={q} value={q}>Quý {q}</option>)}
            </select>
            <select className="form-select" style={{ width: 'auto' }} value={year} onChange={e => setYear(Number(e.target.value))}>
              {[curYear - 1, curYear, curYear + 1].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        )}

        <span style={{
          ...mutedStyle,
          background: 'var(--bg-secondary)', padding: '4px 10px', borderRadius: 999, fontWeight: 600,
        }}>
          {fmtRange(range.from, range.to)}
        </span>
      </div>

      {/* Strip cảnh báo nhanh — chỉ hiện khi có mục cần xử lý */}
      {alerts.length > 0 && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {alerts.map((a, idx) => (
            <div key={idx} style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '5px 11px', borderRadius: 999, fontSize: '0.78rem', fontWeight: 600,
              background: a.bg, color: a.color, border: `1px solid ${a.border}`,
            }}>
              {a.icon} {a.text}
            </div>
          ))}
        </div>
      )}

      {/* 4 KPI chính — 1 hàng gọn */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
        <div className="card" style={{ padding: '14px 16px', borderTop: '3px solid #2563EB' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ ...mutedStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}><FileCheck2 size={14} color="#2563EB" /> Bài đã QC</span>
            <DeltaChip value={m.qcDelta} />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, margin: '4px 0 2px', color: 'var(--text-primary)' }}>{m.qcCount}</div>
          <div style={mutedStyle}>{m.recheckCount} kiểm tra lại · kỳ trước {m.prevQcCount}</div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderTop: `3px solid ${scoreColor(m.avgScore)}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ ...mutedStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}><Sparkles size={14} color={scoreColor(m.avgScore)} /> Điểm QC trung bình</span>
            <DeltaChip value={m.scoreDelta} suffix="đ" />
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, margin: '4px 0 6px', color: scoreColor(m.avgScore) }}>
            {m.avgScore !== null ? <>{m.avgScore}<span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-tertiary)' }}>/100</span></> : '—'}
          </div>
          <div style={{ height: 5, borderRadius: 999, background: 'var(--bg-secondary)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${m.avgScore ?? 0}%`, background: scoreColor(m.avgScore), borderRadius: 999 }} />
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderTop: `3px solid ${m.criticalCount > 0 ? '#DC2626' : '#10B981'}` }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ ...mutedStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}><AlertTriangle size={14} color={m.criticalCount > 0 ? '#DC2626' : '#10B981'} /> Lỗi phát hiện</span>
            {m.criticalCount > 0 && (
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#B91C1C', background: '#FEE2E2', padding: '1px 7px', borderRadius: 999 }}>
                {m.criticalCount} P0/P1
              </span>
            )}
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, margin: '4px 0 2px', color: 'var(--text-primary)' }}>{m.findingsTotal}</div>
          <div style={mutedStyle}>
            {m.confirmRate !== null ? `Xác nhận ${m.confirmRate}%` : 'Chưa duyệt'}
            {m.recheck.fixRate !== null ? ` · Đã sửa ${m.recheck.fixRate}%` : ''}
          </div>
        </div>

        <div className="card" style={{ padding: '14px 16px', borderTop: '3px solid #7C3AED' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ ...mutedStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}><Compass size={14} color="#7C3AED" /> Cơ hội đối thủ</span>
            {m.opportunities.highPriority > 0 && (
              <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7C3AED', background: '#F3E8FF', padding: '1px 7px', borderRadius: 999 }}>
                {m.opportunities.highPriority} ưu tiên cao
              </span>
            )}
          </div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, margin: '4px 0 2px', color: 'var(--text-primary)' }}>{m.opportunities.total}</div>
          <div style={mutedStyle}>{m.opportunities.newArticles} bài mới · {m.opportunities.expandArticles} bổ sung · {m.opportunities.doneInPeriod} xong</div>
        </div>
      </div>

      {/* 2 khối trực quan song song */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 12 }}>
        {/* CỘT TRÁI: Phân bổ lỗi + Pipeline xử lý + 6 tiêu chí điểm */}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: '0.9rem' }}>Phân bổ mức độ lỗi</strong>
              <span style={mutedStyle}>{m.findingsTotal} lỗi</span>
            </div>
            {m.findingsTotal > 0 ? (
              <>
                <div style={{ display: 'flex', height: 10, borderRadius: 999, overflow: 'hidden', background: 'var(--bg-secondary)', gap: 1 }}>
                  {(['P0', 'P1', 'P2', 'P3'] as CiSeverity[]).map(s => {
                    const pct = (m.severity[s] / m.findingsTotal) * 100;
                    if (pct <= 0) return null;
                    return <div key={s} title={`${s}: ${m.severity[s]} (${Math.round(pct)}%)`} style={{ width: `${pct}%`, background: SEV_COLOR[s] }} />;
                  })}
                </div>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
                  {(['P0', 'P1', 'P2', 'P3'] as CiSeverity[]).map(s => (
                    <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.78rem' }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: SEV_COLOR[s] }} />
                      <strong>{s}</strong>
                      <span style={mutedStyle}>{m.severity[s]}</span>
                    </span>
                  ))}
                </div>
              </>
            ) : <div style={mutedStyle}>Chưa có phát hiện trong kỳ.</div>}
          </div>

          <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: '0.9rem' }}>Tiến độ xử lý việc</strong>
              {m.recheck.resolved + m.recheck.unresolved > 0 && (
                <span style={{ fontSize: '0.76rem', color: '#059669', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <CheckCircle2 size={12} /> Kiểm tra lại: {m.recheck.resolved} đã sửa · {m.recheck.unresolved} còn tồn
                </span>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              {[
                { label: 'Đã giao', val: m.tasks.assigned, color: '#2563EB', bg: '#EFF6FF' },
                { label: 'Đã nộp', val: m.tasks.submitted, color: '#D97706', bg: '#FFFBEB' },
                { label: 'Nghiệm thu', val: m.tasks.accepted, color: '#059669', bg: '#ECFDF5' },
              ].map(step => (
                <div key={step.label} style={{ background: step.bg, borderRadius: 10, padding: '8px 10px', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: step.color }}>{step.val}</div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', fontWeight: 600 }}>{step.label}</div>
                </div>
              ))}
            </div>
          </div>

          {m.scoreBreakdown && (
            <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12 }}>
              <strong style={{ fontSize: '0.9rem', display: 'block', marginBottom: 8 }}>Điểm trung bình 6 tiêu chí</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '8px 14px' }}>
                {CRITERIA_META.map(cr => {
                  const val = m.scoreBreakdown![cr.key];
                  const pct = Math.round((val / cr.max) * 100);
                  const col = pct >= 85 ? '#10B981' : pct >= 70 ? '#F59E0B' : '#EF4444';
                  return (
                    <div key={cr.key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', marginBottom: 3 }}>
                        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>{cr.label}</span>
                        <span style={{ fontWeight: 700, color: col }}>{val}/{cr.max}</span>
                      </div>
                      <div style={{ height: 5, borderRadius: 999, background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: col, borderRadius: 999 }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* CỘT PHẢI: Biểu đồ đối thủ + Top cần xử lý / cơ hội */}
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <strong style={{ fontSize: '0.9rem' }}>Cơ hội theo đối thủ</strong>
              <span style={mutedStyle}>{m.opportunities.total} cơ hội</span>
            </div>
            {m.opportunities.byCompetitor.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {m.opportunities.byCompetitor.slice(0, 5).map(comp => {
                  const w = Math.max(8, Math.round((comp.count / maxComp) * 100));
                  return (
                    <div key={comp.name} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, minWidth: 82, color: 'var(--text-secondary)' }}>{comp.name}</span>
                      <div style={{ flex: 1, height: 16, borderRadius: 6, background: 'var(--bg-secondary)', overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${w}%`, background: 'linear-gradient(90deg,#7C3AED,#A78BFA)', borderRadius: 6 }} />
                      </div>
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, minWidth: 26, textAlign: 'right' }}>{comp.count}</span>
                    </div>
                  );
                })}
              </div>
            ) : <div style={mutedStyle}>Chưa có dữ liệu phân tích đối thủ trong kỳ.</div>}
          </div>

          <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 12, flex: 1 }}>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <button
                type="button"
                className={`btn btn-sm ${focusList === 'worst' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFocusList('worst')}
              >
                Bài nhiều P0/P1 ({m.worstArticles.length})
              </button>
              <button
                type="button"
                className={`btn btn-sm ${focusList === 'opps' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setFocusList('opps')}
              >
                Nên làm tiếp ({m.opportunities.topNext.length})
              </button>
            </div>

            {focusList === 'worst' ? (
              m.worstArticles.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {m.worstArticles.map(w => (
                    <div key={w.url} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', padding: '5px 8px', borderRadius: 8, background: 'var(--bg-secondary)' }}>
                      <SeverityBadge severity="P1" />
                      <strong style={{ color: '#DC2626', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>×{w.criticalCount}</strong>
                      <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                        <UrlLink url={w.url} label={w.title} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : <div style={mutedStyle}>Không có bài nào dính lỗi P0/P1 trong kỳ.</div>
            ) : (
              m.opportunities.topNext.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {m.opportunities.topNext.map(o => (
                    <div key={o.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: '0.82rem', padding: '6px 8px', borderRadius: 8, background: 'var(--bg-secondary)' }}>
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {o.priority === 'high' ? '🔴' : o.priority === 'medium' ? '🟡' : '⚪'} {o.topic}
                      </span>
                      <span style={{ ...mutedStyle, whiteSpace: 'nowrap' }}>
                        {o.type === 'new_article' ? 'Bài mới' : 'Bổ sung'}{o.competitor ? ` · ${o.competitor}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              ) : <div style={mutedStyle}>Không có cơ hội đang chờ.</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
