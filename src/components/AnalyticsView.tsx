'use client';

import { useMemo, useState } from 'react';
import { Calendar, Flame, Landmark, TrendingDown, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useWallet } from '@/context/WalletContext';
import {
  buildDailyExpenseHeatmap,
  buildMonthlyTrend,
  buildNetWorthHistory,
  calculateMoMComparison,
  calculateYoYComparison,
  formatAxisIDR,
  formatDateID,
  formatIDR,
} from '@/lib/finance';

export function AnalyticsView() {
  const {
    dataset,
    nowDate,
    walletTierOverrides,
    productTierOverrides,
    loadThreeMonthDummyData,
  } = useWallet();
  const privacy = dataset.profile.privacyMode;
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [nwMonths, setNwMonths] = useState<6 | 12>(6);
  const [nwMode, setNwMode] = useState<'total' | 'tier'>('total');

  const nwHistory = useMemo(
    () =>
      buildNetWorthHistory(
        dataset.wallets,
        dataset.transactions,
        dataset.valuations,
        dataset.investmentProducts,
        nwMonths,
        nowDate,
        walletTierOverrides,
        productTierOverrides
      ),
    [
      dataset.investmentProducts,
      dataset.transactions,
      dataset.valuations,
      dataset.wallets,
      nowDate,
      nwMonths,
      productTierOverrides,
      walletTierOverrides,
    ]
  );

  const nwStats = useMemo(() => {
    if (nwHistory.length === 0) return null;
    const first = nwHistory[0];
    const latest = nwHistory[nwHistory.length - 1];
    const prev = nwHistory.length >= 2 ? nwHistory[nwHistory.length - 2] : first;
    const periodDiff = latest.netWorth - first.netWorth;
    const periodPct =
      first.netWorth !== 0
        ? Math.round((periodDiff / Math.abs(first.netWorth)) * 1000) / 10
        : null;
    const monthDiff = latest.netWorth - prev.netWorth;
    const monthPct =
      prev.netWorth !== 0
        ? Math.round((monthDiff / Math.abs(prev.netWorth)) * 1000) / 10
        : null;
    return { first, latest, prev, periodDiff, periodPct, monthDiff, monthPct };
  }, [nwHistory]);

  const mom = useMemo(
    () =>
      calculateMoMComparison(
        dataset.transactions,
        dataset.categories,
        dataset.subcategories,
        nowDate
      ),
    [dataset.categories, dataset.subcategories, dataset.transactions, nowDate]
  );

  const yoy = useMemo(
    () => calculateYoYComparison(dataset.transactions, nowDate),
    [dataset.transactions, nowDate]
  );

  const trend = useMemo(
    () => buildMonthlyTrend(dataset.transactions, 6, nowDate),
    [dataset.transactions, nowDate]
  );

  const heatmap = useMemo(
    () => buildDailyExpenseHeatmap(dataset.transactions, 84, nowDate),
    [dataset.transactions, nowDate]
  );

  const subById = useMemo(
    () => new Map(dataset.subcategories.map((s) => [s.id, s])),
    [dataset.subcategories]
  );

  const selectedDayInfo = useMemo(() => {
    if (!selectedDay) return null;
    const dayCell = heatmap.find((d) => d.date === selectedDay);
    const txs = dataset.transactions.filter(
      (t) =>
        t.date === selectedDay &&
        (t.type === 'expense' || (t.type === 'transfer' && t.fee > 0))
    );
    return { dayCell, txs };
  }, [dataset.transactions, heatmap, selectedDay]);

  const heatmapColors: Record<0 | 1 | 2 | 3 | 4, string> = {
    0: 'var(--mw-surface-2)',
    1: 'rgba(16, 185, 129, 0.30)',
    2: 'rgba(20, 184, 166, 0.60)',
    3: 'rgba(245, 158, 11, 0.75)',
    4: 'rgba(244, 63, 94, 0.85)',
  };

  // Group heatmap into 12 columns (weeks) of 7 days
  const weeks = useMemo(() => {
    const cols: typeof heatmap[] = [];
    for (let i = 0; i < heatmap.length; i += 7) {
      cols.push(heatmap.slice(i, i + 7));
    }
    return cols;
  }, [heatmap]);

  const busiestDay = useMemo(() => {
    return [...heatmap].sort((a, b) => b.amount - a.amount)[0] ?? null;
  }, [heatmap]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--mw-text)]">
            Analitik Tren &amp; Heatmap
          </h1>
          <p className="text-xs text-[var(--mw-text-muted)]">
            Perbandingan bulan-ke-bulan (MoM), tahunan (YoY), dan kalender intensitas pengeluaran harian
          </p>
        </div>

        {dataset.transactions.length === 0 && (
          <button
            type="button"
            onClick={loadThreeMonthDummyData}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
            style={{ background: 'var(--mw-primary)' }}
          >
            🧪 Muat Data Dummy 3 Bulan
          </button>
        )}
      </div>

      {/* MoM Comparison Cards */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--mw-text-muted)]">
            Perbandingan MoM · {mom.currentLabel} vs {mom.previousLabel}
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: 'Income',
              data: mom.income,
              color: 'var(--mw-income)',
              goodWhenUp: true,
            },
            {
              label: 'Expense',
              data: mom.expense,
              color: 'var(--mw-expense)',
              goodWhenUp: false,
            },
            {
              label: 'Saving Net',
              data: mom.saving,
              color: 'var(--mw-saving)',
              goodWhenUp: true,
            },
            {
              label: 'Net Cashflow',
              data: mom.netCashflow,
              color: 'var(--mw-primary)',
              goodWhenUp: true,
            },
          ].map((card) => {
            const up = card.data.diff >= 0;
            const positiveBadge = card.goodWhenUp ? up : !up;
            return (
              <div key={card.label} className="mw-card rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--mw-text-muted)] font-medium">{card.label}</span>
                  {card.data.pct !== null && (
                    <span
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold tab-num"
                      style={{
                        background: positiveBadge
                          ? 'var(--mw-income-soft)'
                          : 'var(--mw-expense-soft)',
                        color: positiveBadge ? 'var(--mw-income)' : 'var(--mw-expense)',
                      }}
                    >
                      {up ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      {up ? '+' : ''}
                      {card.data.pct}%
                    </span>
                  )}
                </div>
                <div className="text-lg font-extrabold tab-num" style={{ color: card.color }}>
                  {formatIDR(card.data.current, privacy)}
                </div>
                <div className="text-[11px] text-[var(--mw-text-dim)] tab-num">
                  Bulan lalu: {formatIDR(card.data.previous, privacy)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Net Worth Historical Timeline (6 / 12 Months) */}
      <section className="mw-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-[var(--mw-primary)]" />
              <h2 className="text-sm font-bold text-[var(--mw-text)]">
                Pertumbuhan Net Worth Historis ({nwMonths} Bulan)
              </h2>
            </div>
            <p className="text-xs text-[var(--mw-text-dim)] mt-0.5">
              Kurva perkembangan kekayaan bersih bulanan (Liquid, Investasi, dan Tier 1 / 2 / 3)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="inline-flex p-0.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
              <button
                type="button"
                onClick={() => setNwMode('total')}
                className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition"
                style={{
                  background: nwMode === 'total' ? 'var(--mw-primary-soft)' : 'transparent',
                  color: nwMode === 'total' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
                }}
              >
                Net Worth
              </button>
              <button
                type="button"
                onClick={() => setNwMode('tier')}
                className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition"
                style={{
                  background: nwMode === 'tier' ? 'var(--mw-primary-soft)' : 'transparent',
                  color: nwMode === 'tier' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
                }}
              >
                Tier 1 / 2 / 3
              </button>
            </div>

            <div className="inline-flex p-0.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
              {([6, 12] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setNwMonths(m)}
                  className="px-2.5 py-1 rounded-lg font-semibold cursor-pointer transition"
                  style={{
                    background: nwMonths === m ? 'var(--mw-primary-soft)' : 'transparent',
                    color: nwMonths === m ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
                  }}
                >
                  {m}B
                </button>
              ))}
            </div>
          </div>
        </div>

        {nwStats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
              <div className="text-[11px] text-[var(--mw-text-dim)]">Net Worth Saat Ini</div>
              <div className="text-base font-extrabold tab-num text-[var(--mw-text)] mt-0.5">
                {formatIDR(nwStats.latest.netWorth, privacy)}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
              <div className="text-[11px] text-[var(--mw-text-dim)]">
                Perubahan vs {nwStats.prev.fullLabel}
              </div>
              <div
                className="text-base font-extrabold tab-num mt-0.5 flex items-baseline gap-1.5"
                style={{
                  color: nwStats.monthDiff >= 0 ? 'var(--mw-income)' : 'var(--mw-expense)',
                }}
              >
                <span>
                  {nwStats.monthDiff >= 0 ? '+' : ''}
                  {formatIDR(nwStats.monthDiff, privacy)}
                </span>
                {nwStats.monthPct !== null && (
                  <span className="text-[11px] font-bold">
                    ({nwStats.monthPct >= 0 ? '+' : ''}
                    {nwStats.monthPct}%)
                  </span>
                )}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
              <div className="text-[11px] text-[var(--mw-text-dim)]">
                Pertumbuhan {nwMonths} Bulan ({nwStats.first.label} → {nwStats.latest.label})
              </div>
              <div
                className="text-base font-extrabold tab-num mt-0.5 flex items-baseline gap-1.5"
                style={{
                  color: nwStats.periodDiff >= 0 ? 'var(--mw-income)' : 'var(--mw-expense)',
                }}
              >
                <span>
                  {nwStats.periodDiff >= 0 ? '+' : ''}
                  {formatIDR(nwStats.periodDiff, privacy)}
                </span>
                {nwStats.periodPct !== null && (
                  <span className="text-[11px] font-bold">
                    ({nwStats.periodPct >= 0 ? '+' : ''}
                    {nwStats.periodPct}%)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={nwHistory} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="mwNwGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="mwT1Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#2563eb" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#2563eb" stopOpacity={0.06} />
                </linearGradient>
                <linearGradient id="mwT2Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.06} />
                </linearGradient>
                <linearGradient id="mwT3Grad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.06} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--mw-border)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: 'var(--mw-text-dim)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                width={48}
                tick={{ fill: 'var(--mw-text-dim)', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => (privacy ? '•••' : formatAxisIDR(Number(v ?? 0)))}
              />
              <Tooltip
                contentStyle={{
                  background: 'var(--mw-surface)',
                  border: '1px solid var(--mw-border)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  color: 'var(--mw-text)',
                }}
                labelFormatter={(_label, payload) => {
                  const full = (payload?.[0]?.payload as { fullLabel?: string } | undefined)
                    ?.fullLabel;
                  return full ?? String(_label ?? '');
                }}
                formatter={(value, name) => {
                  const labelMap: Record<string, string> = {
                    netWorth: 'Total Net Worth',
                    liquid: 'Liquid',
                    investment: 'Investasi',
                    tier1: 'Tier 1 (Liquid)',
                    tier2: 'Tier 2 (Obligasi/PU/SBN)',
                    tier3: 'Tier 3 (Saham)',
                  };
                  return [formatIDR(Number(value ?? 0), privacy), labelMap[String(name)] ?? String(name)];
                }}
              />
              <Legend
                wrapperStyle={{ fontSize: '11px' }}
                formatter={(v) => {
                  const map: Record<string, string> = {
                    netWorth: 'Total Net Worth',
                    liquid: 'Liquid',
                    investment: 'Investasi',
                    tier1: 'Tier 1 (Liquid)',
                    tier2: 'Tier 2 (Obligasi/PU)',
                    tier3: 'Tier 3 (Saham)',
                  };
                  return map[v] ?? v;
                }}
              />
              {nwMode === 'total' ? (
                <>
                  <Area
                    type="monotone"
                    dataKey="netWorth"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    fill="url(#mwNwGrad)"
                    dot={{ r: 3.5 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="liquid"
                    stroke="#38bdf8"
                    strokeWidth={1.75}
                    fill="none"
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="investment"
                    stroke="#10b981"
                    strokeWidth={1.75}
                    fill="none"
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </>
              ) : (
                <>
                  <Area
                    type="monotone"
                    dataKey="tier1"
                    stackId="tiers"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="url(#mwT1Grad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="tier2"
                    stackId="tiers"
                    stroke="#10b981"
                    strokeWidth={2}
                    fill="url(#mwT2Grad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="tier3"
                    stackId="tiers"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    fill="url(#mwT3Grad)"
                  />
                </>
              )}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Multi-Month Trend Line Chart + YoY Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 mw-card rounded-3xl p-5 space-y-3">
          <div>
            <h2 className="text-sm font-bold text-[var(--mw-text)]">
              Tren Arus Kas 6 Bulan (Income · Expense · Saving)
            </h2>
            <p className="text-xs text-[var(--mw-text-dim)]">
              Pantau kestabilan pemasukan, pengeluaran, dan porsi tabungan tiap bulan
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--mw-border)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--mw-text-dim)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={48}
                  tick={{ fill: 'var(--mw-text-dim)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (privacy ? '•••' : formatAxisIDR(Number(v ?? 0)))}
                />
                <Tooltip
                  contentStyle={{
                    background: 'var(--mw-surface)',
                    border: '1px solid var(--mw-border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(v, name) => [
                    formatIDR(Number(v ?? 0), privacy),
                    name === 'income' ? 'Income' : name === 'expense' ? 'Expense' : 'Saving',
                  ]}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px' }}
                  formatter={(v) => (v === 'income' ? 'Income' : v === 'expense' ? 'Expense' : 'Saving')}
                />
                <Line type="monotone" dataKey="income" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3.5 }} />
                <Line type="monotone" dataKey="expense" stroke="#f43f5e" strokeWidth={2.5} dot={{ r: 3.5 }} />
                <Line type="monotone" dataKey="saving" stroke="#38bdf8" strokeWidth={2.5} dot={{ r: 3.5 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* YoY Card */}
        <div className="lg:col-span-4 mw-card rounded-3xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--mw-primary)]" />
              <h2 className="text-sm font-bold text-[var(--mw-text)]">
                Ringkasan Tahunan (YoY · {yoy.currentYear})
              </h2>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] flex items-center justify-between">
                <span className="text-[var(--mw-text-muted)]">Total Income {yoy.currentYear}</span>
                <span className="font-bold tab-num text-[var(--mw-income)]">
                  {formatIDR(yoy.income.current, privacy)}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] flex items-center justify-between">
                <span className="text-[var(--mw-text-muted)]">Total Expense {yoy.currentYear}</span>
                <span className="font-bold tab-num text-[var(--mw-expense)]">
                  {formatIDR(yoy.expense.current, privacy)}
                </span>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] flex items-center justify-between">
                <span className="text-[var(--mw-text-muted)]">Total Saving {yoy.currentYear}</span>
                <span className="font-bold tab-num text-[var(--mw-saving)]">
                  {formatIDR(yoy.saving.current, privacy)}
                </span>
              </div>
            </div>
          </div>

          <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-xs text-[var(--mw-text-muted)]">
            {yoy.hasPreviousYearData ? (
              <span>
                Dibanding {yoy.previousYear}: Expense{' '}
                <b className="text-[var(--mw-text)]">
                  {yoy.expense.pct !== null ? `${yoy.expense.pct > 0 ? '+' : ''}${yoy.expense.pct}%` : '-'}
                </b>
                , Saving{' '}
                <b className="text-[var(--mw-text)]">
                  {yoy.saving.pct !== null ? `${yoy.saving.pct > 0 ? '+' : ''}${yoy.saving.pct}%` : '-'}
                </b>
                .
              </span>
            ) : (
              <span>
                Perbandingan delta YoY dengan tahun {yoy.previousYear} akan muncul otomatis begitu data lintas tahun tersedia.
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Daily Expense Heatmap (84 Days / 12 Weeks) */}
      <section className="mw-card rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[var(--mw-expense)]" />
              <h2 className="text-sm font-bold text-[var(--mw-text)]">
                Heatmap Pengeluaran Harian (12 Minggu Terakhir)
              </h2>
            </div>
            <p className="text-xs text-[var(--mw-text-muted)] mt-0.5">
              Klik kotak tanggal untuk melihat rincian pengeluaran hari tersebut.
              {busiestDay && busiestDay.amount > 0
                ? ` Hari terbesar: ${formatDateID(busiestDay.date)} (${formatIDR(busiestDay.amount, privacy)}).`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--mw-text-dim)]">
            <span>Hemat</span>
            {([0, 1, 2, 3, 4] as const).map((lvl) => (
              <span
                key={lvl}
                className="w-3.5 h-3.5 rounded"
                style={{ background: heatmapColors[lvl] }}
              />
            ))}
            <span>Tinggi</span>
          </div>
        </div>

        <div className="overflow-x-auto mw-scroll pb-1">
          <div className="inline-flex gap-1.5 min-w-max">
            {weeks.map((week, wIdx) => (
              <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                {week.map((day) => {
                  const isSel = selectedDay === day.date;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDay(isSel ? null : day.date)}
                      title={`${formatDateID(day.date)}: ${formatIDR(day.amount, privacy)} (${day.count} transaksi)`}
                      className="w-6 h-6 sm:w-7 sm:h-7 rounded-md transition cursor-pointer flex items-center justify-center text-[10px] font-medium"
                      style={{
                        background: heatmapColors[day.level],
                        outline: isSel ? '2px solid var(--mw-primary)' : 'none',
                        color: day.level >= 3 ? '#fff' : 'var(--mw-text-dim)',
                      }}
                    >
                      {day.date.slice(8)}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {selectedDayInfo && (
          <div className="p-3.5 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--mw-text)]">
                Detail {formatDateID(selectedDay!)}
              </span>
              <span className="font-bold tab-num text-[var(--mw-expense)]">
                Total {formatIDR(selectedDayInfo.dayCell?.amount ?? 0, privacy)}
              </span>
            </div>
            {selectedDayInfo.txs.length === 0 ? (
              <div className="text-[var(--mw-text-muted)]">
                Tidak ada pengeluaran di tanggal ini — hari hemat!
              </div>
            ) : (
              <div className="divide-y divide-[var(--mw-border)]">
                {selectedDayInfo.txs.map((t) => (
                  <div key={t.id} className="py-1.5 flex items-center justify-between gap-2">
                    <span className="text-[var(--mw-text)] truncate">
                      {t.subcategoryId ? subById.get(t.subcategoryId)?.name : 'Biaya Admin'}{' '}
                      {t.note ? `· ${t.note}` : ''}
                    </span>
                    <span className="font-semibold tab-num text-[var(--mw-expense)] shrink-0">
                      -{formatIDR(t.type === 'expense' ? t.amount : t.fee, privacy)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Category MoM Shift Table */}
      {mom.categoryChanges.length > 0 && (
        <section className="mw-card rounded-3xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--mw-text)]">
            Perubahan Pengeluaran per Kategori ({mom.currentLabel} vs {mom.previousLabel})
          </h2>
          <div className="divide-y divide-[var(--mw-border)] text-xs">
            {mom.categoryChanges.slice(0, 8).map((c) => (
              <div key={c.categoryId} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ background: c.color }}
                  />
                  <span className="font-semibold text-[var(--mw-text)] truncate">
                    {c.categoryName}
                  </span>
                </div>
                <div className="flex items-center gap-4 shrink-0 tab-num">
                  <span className="text-[var(--mw-text-dim)] hidden sm:inline">
                    Lalu: {formatIDR(c.previous, privacy)}
                  </span>
                  <span className="font-bold text-[var(--mw-text)]">
                    {formatIDR(c.current, privacy)}
                  </span>
                  <span
                    className="font-bold min-w-[76px] text-right"
                    style={{
                      color: c.diff <= 0 ? 'var(--mw-income)' : 'var(--mw-expense)',
                    }}
                  >
                    {c.diff > 0 ? '+' : ''}
                    {formatIDR(c.diff, privacy)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
