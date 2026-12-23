'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  FlaskConical,
  Plus,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DynamicIcon } from '@/components/IconMap';
import { useWallet } from '@/context/WalletContext';
import { generateFinancialInsights } from '@/lib/advisor';
import {
  buildMonthlyTrend,
  calculateCategoryBudgets,
  calculateFinancialAllocation,
  calculateGoalProgress,
  formatAxisIDR,
  formatIDR,
  formatIDRCompact,
} from '@/lib/finance';

export function DashboardView() {
  const router = useRouter();
  const {
    dataset,
    nowDate,
    periodLabel,
    periodTransactions,
    periodSummary,
    walletBalances,
    visibleWalletBalances,
    netWorth,
    walletTierOverrides,
    productTierOverrides,
    openQuickInput,
    openReceiptScanner,
    loadThreeMonthDummyData,
  } = useWallet();

  const privacy = dataset.profile.privacyMode;

  const dismissStorageKey = `mw_hide_dummy_banner_v1:${dataset.profile.id}`;
  const [dummyBannerDismissed, setDummyBannerDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(`mw_hide_dummy_banner_v1:${dataset.profile.id}`) === 'true';
    } catch {
      return false;
    }
  });

  const handleDismissDummyBanner = () => {
    setDummyBannerDismissed(true);
    try {
      window.localStorage.setItem(dismissStorageKey, 'true');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  // Donut drill-down state: null = top-level categories, string = specific categoryId
  const [drillCatId, setDrillCatId] = useState<string | null>(null);

  const investmentSummary = useMemo(() => {
    const invWallets = visibleWalletBalances.filter((b) => b.wallet.group === 'investment');
    if (invWallets.length === 0) return null;
    const costBasis = invWallets.reduce((s, b) => s + b.costBasis, 0);
    const balance = invWallets.reduce((s, b) => s + b.balance, 0);
    const unrealizedGain = balance - costBasis;
    const unrealizedGainPct = costBasis > 0 ? (unrealizedGain / costBasis) * 100 : null;
    return { costBasis, balance, unrealizedGain, unrealizedGainPct };
  }, [visibleWalletBalances]);

  const allocation = useMemo(
    () =>
      calculateFinancialAllocation(
        walletBalances,
        dataset.investmentProducts,
        walletTierOverrides,
        productTierOverrides
      ),
    [walletBalances, dataset.investmentProducts, walletTierOverrides, productTierOverrides]
  );

  const allocationChartData = useMemo(
    () => allocation.tiers.filter((t) => t.amount > 0),
    [allocation.tiers]
  );

  const aiReport = useMemo(() => generateFinancialInsights(dataset, nowDate), [dataset, nowDate]);

  const monthlyTrend = useMemo(
    () => buildMonthlyTrend(dataset.transactions, 6, nowDate),
    [dataset.transactions, nowDate]
  );

  const expenseBudgets = useMemo(
    () =>
      calculateCategoryBudgets(
        dataset.categories,
        dataset.subcategories,
        periodTransactions,
        'expense'
      ),
    [dataset.categories, dataset.subcategories, periodTransactions]
  );

  const criticalBudgets = useMemo(() => {
    return [...expenseBudgets.items]
      .filter((i) => i.effectiveBudget !== null)
      .sort((a, b) => (b.pct ?? 0) - (a.pct ?? 0))
      .slice(0, 4);
  }, [expenseBudgets.items]);

  // Donut data (Category level OR drilled-down Sub-category level) with percentages
  const donutData = useMemo(() => {
    let raw: { id: string; name: string; value: number; color: string }[];
    if (drillCatId) {
      const catItem = expenseBudgets.items.find((i) => i.category.id === drillCatId);
      if (!catItem) return [];
      const palette = ['#10b981', '#14b8a6', '#38bdf8', '#f59e0b', '#f97316', '#f43f5e', '#64748b'];
      raw = catItem.subStatuses
        .filter((s) => s.actual > 0)
        .sort((a, b) => b.actual - a.actual)
        .map((s, idx) => ({
          id: s.subcategory.id,
          name: s.subcategory.name,
          value: s.actual,
          color: palette[idx % palette.length],
        }));
    } else {
      raw = expenseBudgets.items
        .filter((i) => i.actual > 0)
        .sort((a, b) => b.actual - a.actual)
        .map((i) => ({
          id: i.category.id,
          name: i.category.name,
          value: i.actual,
          color: i.category.color,
        }));
    }
    const total = raw.reduce((s, d) => s + d.value, 0);
    return raw.map((d) => ({
      ...d,
      pct: total > 0 ? Math.round((d.value / total) * 1000) / 10 : 0,
    }));
  }, [drillCatId, expenseBudgets.items]);

  const drillCatName = drillCatId
    ? dataset.categories.find((c) => c.id === drillCatId)?.name ?? ''
    : '';

  const formatPct = (pct: number) => `${pct.toFixed(1).replace(/\.0$/, '').replace('.', ',')}%`;

  const handleDonutSelect = (itemId: string) => {
    if (!drillCatId) {
      setDrillCatId(itemId);
      return;
    }
    router.push(
      `/transactions?type=expense&category=${encodeURIComponent(drillCatId)}&subcategory=${encodeURIComponent(itemId)}`
    );
  };

  const greeting = (() => {
    const h = new Date().getHours();
    if (h < 11) return 'Selamat pagi';
    if (h < 15) return 'Selamat siang';
    if (h < 18) return 'Selamat sore';
    return 'Selamat malam';
  })();

  return (
    <div className="space-y-5">
      {/* Greeting & Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[var(--mw-text-muted)]">
            {greeting}, {dataset.profile.displayName}
          </p>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--mw-text)]">
            Ringkasan {periodLabel}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openReceiptScanner}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--mw-surface)] hover:bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <Camera className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
            <span>Scan Struk</span>
          </button>
          <button
            type="button"
            onClick={() => openQuickInput({ mode: 'create', type: 'transfer' })}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--mw-surface)] hover:bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
            <span>Transfer</span>
          </button>
          <button
            type="button"
            onClick={() => openQuickInput({ mode: 'create', type: 'expense' })}
            className="hidden sm:inline-flex px-3.5 py-2 rounded-xl text-xs font-semibold text-white items-center gap-1.5 cursor-pointer transition"
            style={{ background: 'var(--mw-primary)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Transaksi Baru</span>
          </button>
        </div>
      </div>

      {/* AI Advisor Quick Highlight Strip (or 1-Click Dummy Data Starter when empty & not dismissed) */}
      {dataset.transactions.length === 0 ? (
        !dummyBannerDismissed && (
          <div className="mw-card rounded-2xl p-4 pr-12 relative flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={handleDismissDummyBanner}
              aria-label="Tutup banner Muat Data Dummy"
              title="Tutup"
              className="absolute top-3 right-3 p-1.5 rounded-lg bg-[var(--mw-surface-2)] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] hover:bg-[var(--mw-surface-3)] transition cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[var(--mw-primary-soft)] text-[var(--mw-primary)] flex items-center justify-center shrink-0">
                <FlaskConical className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="font-semibold text-[var(--mw-text)]">
                  Ingin lihat grafik MoM, Heatmap, Portofolio Bibit 5 Produk, &amp; AI Advisor langsung hidup?
                </div>
                <div className="text-[var(--mw-text-muted)]">
                  Coba muat Data Dummy 3 Bulan — bisa dihapus kembali ke 0 dalam 1 klik kapan saja.
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={loadThreeMonthDummyData}
              className="px-3.5 py-2 rounded-xl font-semibold text-white shrink-0 cursor-pointer"
              style={{ background: 'var(--mw-primary)' }}
            >
              🧪 Muat Data Dummy 3 Bulan
            </button>
          </div>
        )
      ) : (
        <Link
          href="/advisor"
          className="mw-card rounded-2xl p-3.5 flex items-center justify-between gap-3 hover:border-[var(--mw-primary)] transition text-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[var(--mw-primary-soft)] text-[var(--mw-primary)] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="font-semibold text-[var(--mw-text)] truncate">
                AI Advisor · Skor {aiReport.score}/100 ({aiReport.scoreLabel})
              </div>
              <div className="text-[var(--mw-text-muted)] truncate">
                {aiReport.cards[0]?.title || aiReport.headline}
              </div>
            </div>
          </div>
          <span className="text-[var(--mw-primary)] font-semibold shrink-0 inline-flex items-center gap-0.5">
            Tanya AI <ChevronRight className="w-3.5 h-3.5" />
          </span>
        </Link>
      )}

      {/* Top Row: Net Worth Hero + Clickable Income & Expense Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Hero Net Worth Card */}
        <div className="lg:col-span-6 mw-hero-gradient rounded-3xl p-5 sm:p-6 text-white flex flex-col justify-between shadow-lg min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="text-xs font-medium text-blue-100/85 uppercase tracking-wider">
              Net Worth
            </div>
            <div className="text-2xl sm:text-4xl font-extrabold tab-num tracking-tight break-words">
              {formatIDR(netWorth.netWorth, privacy)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-5 mt-5 border-t border-white/15">
            <div className="min-w-0">
              <div className="text-xs text-blue-100/80">Saldo Liquid</div>
              <div className="text-sm sm:text-base font-bold tab-num mt-0.5 truncate">
                {formatIDR(netWorth.liquid, privacy)}
              </div>
            </div>
            <Link href="/wallets" className="group min-w-0">
              <div className="text-xs text-blue-100/80 flex items-center gap-1.5 flex-wrap">
                <span>Investasi</span>
                {investmentSummary && investmentSummary.unrealizedGainPct !== null && (
                  <span className="px-1.5 py-0.5 rounded bg-white/15 text-[10px] font-bold">
                    {investmentSummary.unrealizedGain >= 0 ? '+' : ''}
                    {investmentSummary.unrealizedGainPct.toFixed(1).replace('.', ',')}%
                  </span>
                )}
              </div>
              <div className="text-sm sm:text-base font-bold tab-num mt-0.5 group-hover:underline truncate">
                {formatIDR(netWorth.investment, privacy)}
              </div>
            </Link>
          </div>
        </div>

        {/* 2 Clickable KPI Cards: Income & Expense */}
        <div className="lg:col-span-6 grid grid-cols-2 gap-3">
          <Link
            href="/transactions?type=income"
            className="mw-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0 hover:border-[var(--mw-income)] transition group"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-[var(--mw-text-muted)]">Income</span>
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--mw-income-soft)', color: 'var(--mw-income)' }}
              >
                <ArrowDownLeft className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4 min-w-0">
              <div
                className="text-lg sm:text-2xl font-extrabold tab-num truncate"
                style={{ color: 'var(--mw-income)' }}
              >
                {formatIDR(periodSummary.income, privacy)}
              </div>
              <div className="text-xs text-[var(--mw-text-dim)] mt-1 flex items-center justify-between gap-1">
                <span className="truncate">{periodLabel}</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--mw-text-dim)] group-hover:text-[var(--mw-income)] group-hover:translate-x-0.5 transition" />
              </div>
            </div>
          </Link>

          <Link
            href="/transactions?type=expense"
            className="mw-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0 hover:border-[var(--mw-expense)] transition group"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold text-[var(--mw-text-muted)]">Expense</span>
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'var(--mw-expense-soft)', color: 'var(--mw-expense)' }}
              >
                <ArrowUpRight className="w-4 h-4" />
              </span>
            </div>
            <div className="mt-4 min-w-0">
              <div
                className="text-lg sm:text-2xl font-extrabold tab-num truncate"
                style={{ color: 'var(--mw-expense)' }}
              >
                {formatIDR(periodSummary.expense, privacy)}
              </div>
              <div className="text-xs text-[var(--mw-text-dim)] mt-1 flex items-center justify-between gap-1">
                <span className="truncate">{periodLabel} · Detail kategori</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--mw-text-dim)] group-hover:text-[var(--mw-expense)] group-hover:translate-x-0.5 transition" />
              </div>
            </div>
          </Link>
        </div>
      </div>

      {/* Financial Allocation Pie Chart (Tier 1 / Tier 2 / Tier 3) */}
      <section className="mw-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[var(--mw-text)]">Alokasi Keuangan</h2>
            <p className="text-xs text-[var(--mw-text-muted)]">
              Proporsi aset pada Tier 1 (Liquid), Tier 2 (Obligasi/PU/SBN), dan Tier 3 (Saham)
            </p>
          </div>
          <Link
            href="/settings#allocation-tiers"
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--mw-surface-2)] hover:bg-[var(--mw-surface-3)] border border-[var(--mw-border)] text-[var(--mw-text)] inline-flex items-center gap-1.5 transition"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
            <span>Atur Tier</span>
          </Link>
        </div>

        {allocation.total <= 0 ? (
          <div className="py-8 text-center space-y-2 text-xs text-[var(--mw-text-muted)]">
            <p>Belum ada saldo aset yang masuk ke Tier 1, Tier 2, atau Tier 3.</p>
            <Link
              href="/settings#allocation-tiers"
              className="inline-flex items-center gap-1 font-semibold text-[var(--mw-primary)] hover:underline"
            >
              Atur pengelompokan Tier di Settings <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
            <div className="lg:col-span-4 h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={allocationChartData}
                    dataKey="amount"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={2}
                  >
                    {allocationChartData.map((entry) => (
                      <Cell key={entry.tier} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      background: 'var(--mw-surface)',
                      border: '1px solid var(--mw-border)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: 'var(--mw-text)',
                    }}
                    formatter={(value, _name, item) => {
                      const pct = (item?.payload as { pct?: number } | undefined)?.pct ?? 0;
                      return `${formatIDR(Number(value ?? 0), privacy)} (${formatPct(pct)})`;
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {allocation.tiers.map((t) => (
                <div
                  key={t.tier}
                  className="p-3.5 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--mw-text)] min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ background: t.color }}
                        />
                        <span className="truncate">{t.shortName}</span>
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-bold tab-num shrink-0"
                        style={{ background: `${t.color}20`, color: t.color }}
                      >
                        {formatPct(t.pct)}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--mw-text-dim)] truncate">
                      {t.subtitle}
                    </div>
                    <div className="text-sm sm:text-base font-extrabold tab-num text-[var(--mw-text)]">
                      {formatIDR(t.amount, privacy)}
                    </div>
                    <div className="h-1.5 rounded-full bg-[var(--mw-surface-3)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, t.pct)}%`, background: t.color }}
                      />
                    </div>
                  </div>

                  {t.items.length > 0 ? (
                    <div className="pt-2 border-t border-[var(--mw-border)] space-y-1">
                      {t.items.slice(0, 3).map((item) => (
                        <div
                          key={`${item.kind}-${item.id}`}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <span className="text-[var(--mw-text-muted)] truncate">
                            {item.parentName ? `${item.parentName} · ${item.name}` : item.name}
                          </span>
                          <span className="font-semibold tab-num text-[var(--mw-text)] shrink-0">
                            {formatIDRCompact(item.amount, privacy)}
                          </span>
                        </div>
                      ))}
                      {t.items.length > 3 && (
                        <div className="text-[11px] text-[var(--mw-text-dim)]">
                          +{t.items.length - 3} aset lainnya
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-[var(--mw-border)] text-[11px] text-[var(--mw-text-dim)]">
                      Belum ada saldo di {t.shortName}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Live Wallet Strip */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--mw-text)]">Saldo Dompet Live</h2>
          <Link
            href="/wallets"
            className="text-xs font-semibold text-[var(--mw-primary)] inline-flex items-center gap-0.5 hover:underline"
          >
            <span>Lihat semua ({visibleWalletBalances.length})</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex gap-3 overflow-x-auto mw-scroll pb-1.5">
          {visibleWalletBalances.slice(0, 8).map((item) => {
            const w = item.wallet;
            return (
              <Link
                key={w.id}
                href={`/wallets?wallet=${w.id}`}
                className="mw-card rounded-2xl p-3.5 min-w-[158px] sm:min-w-[172px] shrink-0 hover:border-[var(--mw-primary)] transition space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center"
                    style={{ background: `${w.color}22`, color: w.color }}
                  >
                    <DynamicIcon name={w.icon} className="w-4 h-4" />
                  </div>
                  {item.unrealizedGainPct !== null && (
                    <span
                      className="text-xs font-semibold tab-num px-1.5 py-0.5 rounded-md"
                      style={{
                        background:
                          item.unrealizedGain >= 0
                            ? 'var(--mw-income-soft)'
                            : 'var(--mw-expense-soft)',
                        color:
                          item.unrealizedGain >= 0
                            ? 'var(--mw-income)'
                            : 'var(--mw-expense)',
                      }}
                    >
                      {item.unrealizedGain >= 0 ? '+' : ''}
                      {item.unrealizedGainPct.toFixed(1).replace('.', ',')}%
                    </span>
                  )}
                </div>
                <div>
                  <div className="text-xs text-[var(--mw-text-muted)] truncate">{w.name}</div>
                  <div className="text-sm font-bold tab-num text-[var(--mw-text)] mt-0.5">
                    {formatIDR(item.balance, privacy)}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Charts Row: Income vs Expense Bar + Category Donut with Drill-Down */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 mw-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                Income vs Expense (6 Bulan)
              </h2>
              <p className="text-xs text-[var(--mw-text-muted)]">
                Perbandingan arus kas bulanan
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[var(--mw-text-muted)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
                Income
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-red-400" />
                Expense
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyTrend} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
                <XAxis
                  dataKey="label"
                  tick={{ fill: 'var(--mw-text-dim)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  width={48}
                  tick={{ fill: 'var(--mw-text-dim)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => formatAxisIDR(Number(v ?? 0))}
                />
                <Tooltip
                  cursor={{ fill: 'var(--mw-surface-2)' }}
                  contentStyle={{
                    background: 'var(--mw-surface)',
                    border: '1px solid var(--mw-border)',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: 'var(--mw-text)',
                  }}
                  formatter={(value) => formatIDR(Number(value ?? 0), privacy)}
                />
                <Bar dataKey="income" name="Income" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={24} />
                <Bar dataKey="expense" name="Expense" fill="#f87171" radius={[6, 6, 0, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Expense Donut with Category -> Sub-Category Drill-down */}
        <div className="lg:col-span-5 mw-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                {drillCatId ? `Detail: ${drillCatName}` : 'Komposisi Pengeluaran'}
              </h2>
              <p className="text-xs text-[var(--mw-text-muted)]">
                {drillCatId
                  ? 'Klik sub-kategori untuk lihat daftar transaksi'
                  : 'Klik kategori untuk drill-down'}
              </p>
            </div>
            {drillCatId && (
              <button
                type="button"
                onClick={() => setDrillCatId(null)}
                className="px-2.5 py-1 rounded-xl text-xs font-medium bg-[var(--mw-surface-2)] text-[var(--mw-text)] inline-flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Semua
              </button>
            )}
          </div>

          {donutData.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center px-4 space-y-2">
              <p className="text-xs text-[var(--mw-text-muted)]">
                Belum ada pengeluaran pada periode {periodLabel}.
              </p>
              <button
                type="button"
                onClick={() => openQuickInput({ mode: 'create', type: 'expense' })}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                style={{ background: 'var(--mw-primary)' }}
              >
                Catat Pengeluaran Pertama
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={donutData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={44}
                      outerRadius={70}
                      paddingAngle={2}
                      onClick={(_, index) => {
                        const target = donutData[index];
                        if (target) handleDonutSelect(target.id);
                      }}
                      className="cursor-pointer"
                    >
                      {donutData.map((entry) => (
                        <Cell key={entry.id} fill={entry.color} stroke="none" />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        background: 'var(--mw-surface)',
                        border: '1px solid var(--mw-border)',
                        borderRadius: '12px',
                        fontSize: '12px',
                        color: 'var(--mw-text)',
                      }}
                      formatter={(value, _name, item) => {
                        const pct = (item?.payload as { pct?: number } | undefined)?.pct ?? 0;
                        return `${formatIDR(Number(value ?? 0), privacy)} (${formatPct(pct)})`;
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 max-h-44 overflow-y-auto mw-scroll pr-1">
                {donutData.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleDonutSelect(item.id)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs hover:bg-[var(--mw-surface-2)] cursor-pointer transition group"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ background: item.color }}
                      />
                      <span className="text-[var(--mw-text)] truncate">{item.name}</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <span className="font-semibold tab-num text-[var(--mw-text-muted)]">
                        {formatIDRCompact(item.value, privacy)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold tab-num bg-[var(--mw-surface-2)] text-[var(--mw-text)]">
                        {formatPct(item.pct)}
                      </span>
                      <ChevronRight className="w-3 h-3 text-[var(--mw-text-dim)] group-hover:text-[var(--mw-primary)] transition" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Budget Bulan Ini + Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Budget Progress */}
        <div className="lg:col-span-6 mw-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--mw-text)]">Budget Bulan Ini</h2>
            <Link href="/budget" className="text-xs font-semibold text-[var(--mw-primary)] hover:underline">
              Kelola
            </Link>
          </div>
          <div className="space-y-3">
            {criticalBudgets.map((item) => {
              const pct = item.pct ?? 0;
              const barColor =
                item.status === 'over'
                  ? 'var(--mw-expense)'
                  : item.status === 'warn'
                    ? 'var(--mw-warn)'
                    : 'var(--mw-primary)';
              return (
                <div key={item.category.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--mw-text)] truncate">
                      {item.category.name}
                    </span>
                    <span className="tab-num font-semibold" style={{ color: barColor }}>
                      {pct}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[var(--mw-surface-2)] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.min(100, pct)}%`, background: barColor }}
                    />
                  </div>
                  <div className="flex justify-between text-xs text-[var(--mw-text-dim)] tab-num">
                    <span>{formatIDR(item.actual, privacy)}</span>
                    <span>dari {formatIDR(item.effectiveBudget ?? 0, privacy)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Goals Preview */}
        <div className="lg:col-span-6 mw-card rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[var(--mw-text)]">Target Tabungan</h2>
            <Link href="/goals" className="text-xs font-semibold text-[var(--mw-primary)] hover:underline">
              Semua
            </Link>
          </div>
          <div className="space-y-3">
            {dataset.goals.slice(0, 3).map((g) => {
              const prog = calculateGoalProgress(
                g,
                dataset.transactions,
                nowDate,
                dataset.goalContributions,
                dataset.investmentProducts,
                dataset.sharedGoalPeers?.[g.id],
                walletBalances
              );
              return (
                <div key={g.id} className="p-3 rounded-xl bg-[var(--mw-surface-2)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <DynamicIcon name={g.icon} className="w-4 h-4 shrink-0" style={{ color: g.color }} />
                      <span className="text-xs font-semibold text-[var(--mw-text)] truncate">
                        {g.name}
                      </span>
                      {g.isShared && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded-md bg-[var(--mw-primary-soft)] text-[var(--mw-primary)]">
                          Bersama
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-bold tab-num text-[var(--mw-primary)]">
                      {prog.pct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--mw-surface-3)] overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${prog.pct}%`, background: g.color }}
                    />
                  </div>
                  <div className="text-xs text-[var(--mw-text-muted)] tab-num">
                    {formatIDR(prog.saved, privacy)} / {formatIDR(g.targetAmount, privacy)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
