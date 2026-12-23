'use client';

import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Check, Scale, X } from 'lucide-react';
import { useWallet } from '@/context/WalletContext';
import {
  calculateFinancialAllocation,
  calculateTierRebalancing,
  formatIDR,
  parseAmountExpression,
  type AllocationTierTargets,
} from '@/lib/finance';

interface RebalanceCalculatorModalProps {
  open: boolean;
  onClose: () => void;
}

const PRESETS: { label: string; targets: AllocationTierTargets }[] = [
  { label: 'Konservatif 40/45/15', targets: { tier1: 40, tier2: 45, tier3: 15 } },
  { label: 'Seimbang 30/40/30', targets: { tier1: 30, tier2: 40, tier3: 30 } },
  { label: 'Agresif 20/30/50', targets: { tier1: 20, tier2: 30, tier3: 50 } },
];

const DEPOSIT_CHIPS = [
  { label: '+1jt', raw: '1jt' },
  { label: '+3jt', raw: '3jt' },
  { label: '+5jt', raw: '5jt' },
  { label: '+10jt', raw: '10jt' },
];

export function RebalanceCalculatorModal({ open, onClose }: RebalanceCalculatorModalProps) {
  const {
    dataset,
    walletBalances,
    walletTierOverrides,
    productTierOverrides,
    allocationTierTargets,
    setAllocationTierTargets,
  } = useWallet();

  const privacy = dataset.profile.privacyMode;

  const [mode, setMode] = useState<'deposit' | 'full'>('deposit');
  const [depositInput, setDepositInput] = useState('5jt');
  const [draftTargets, setDraftTargets] = useState<AllocationTierTargets>(allocationTierTargets);
  const [prevSavedTargets, setPrevSavedTargets] = useState<AllocationTierTargets>(allocationTierTargets);

  if (
    prevSavedTargets.tier1 !== allocationTierTargets.tier1 ||
    prevSavedTargets.tier2 !== allocationTierTargets.tier2 ||
    prevSavedTargets.tier3 !== allocationTierTargets.tier3
  ) {
    setPrevSavedTargets(allocationTierTargets);
    setDraftTargets(allocationTierTargets);
  }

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

  const parsedDeposit = useMemo(() => parseAmountExpression(depositInput).value, [depositInput]);

  const result = useMemo(
    () => calculateTierRebalancing(allocation, draftTargets, parsedDeposit),
    [allocation, draftTargets, parsedDeposit]
  );

  if (!open) return null;

  const formatPct = (pct: number) => `${pct.toFixed(1).replace(/\.0$/, '').replace('.', ',')}%`;

  const targetsChanged =
    draftTargets.tier1 !== allocationTierTargets.tier1 ||
    draftTargets.tier2 !== allocationTierTargets.tier2 ||
    draftTargets.tier3 !== allocationTierTargets.tier3;

  const updateDraft = (key: keyof AllocationTierTargets, val: string) => {
    const num = Number(val);
    setDraftTargets((prev) => ({
      ...prev,
      [key]: Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0,
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'var(--mw-backdrop)' }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto mw-scroll rounded-t-3xl sm:rounded-3xl bg-[var(--mw-surface)] border border-[var(--mw-border)] p-5 space-y-4 text-xs animate-sheet-up shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-[var(--mw-primary-soft)] text-[var(--mw-primary)] flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-[var(--mw-text)]">
                Kalkulator Rebalancing Tier 1 / 2 / 3
              </h2>
              <p className="text-[11px] text-[var(--mw-text-muted)]">
                Atur target rasio idealmu dan hitung pembagian dana baru agar portofolio tetap seimbang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kalkulator"
            className="p-1.5 rounded-xl bg-[var(--mw-surface-2)] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Target Ratio Editor */}
        <div className="p-3.5 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[var(--mw-text)]">Target Rasio Ideal (%)</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setDraftTargets(p.targets)}
                  className="px-2 py-1 rounded-lg text-[10px] font-medium bg-[var(--mw-surface)] hover:border-[var(--mw-primary)] border border-[var(--mw-border)] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] cursor-pointer transition"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { key: 'tier1', label: 'Tier 1 (Liquid)', color: '#2563eb' },
                { key: 'tier2', label: 'Tier 2 (Obligasi/PU)', color: '#10b981' },
                { key: 'tier3', label: 'Tier 3 (Saham)', color: '#f59e0b' },
              ] as const
            ).map((field) => (
              <div key={field.key} className="space-y-1">
                <label className="flex items-center gap-1.5 text-[11px] text-[var(--mw-text-muted)]">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: field.color }}
                  />
                  <span className="truncate">{field.label}</span>
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={draftTargets[field.key]}
                    onChange={(e) => updateDraft(field.key, e.target.value)}
                    className="w-full px-2.5 py-2 pr-7 rounded-xl text-sm font-bold tab-num bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
                  />
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-[var(--mw-text-dim)]">
                    %
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span
              className="text-[11px] font-semibold tab-num"
              style={{
                color: result.isValidTargetSum ? 'var(--mw-income)' : 'var(--mw-expense)',
              }}
            >
              Total Target: {formatPct(result.targetSum)}
              {!result.isValidTargetSum ? ' (harus tepat 100%)' : ' ✓'}
            </span>
            <button
              type="button"
              disabled={!result.isValidTargetSum || !targetsChanged}
              onClick={() => setAllocationTierTargets(draftTargets)}
              className="px-3 py-1.5 rounded-xl text-[11px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              style={{ background: 'var(--mw-primary)' }}
            >
              <Check className="w-3.5 h-3.5" />
              <span>Simpan Target</span>
            </button>
          </div>
        </div>

        {/* Mode Switch + Deposit Amount Input */}
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
            <button
              type="button"
              onClick={() => setMode('deposit')}
              className="py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer transition"
              style={{
                background: mode === 'deposit' ? 'var(--mw-primary-soft)' : 'transparent',
                color: mode === 'deposit' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
              }}
            >
              Alokasi Dana Baru (Tanpa Jual)
            </button>
            <button
              type="button"
              onClick={() => setMode('full')}
              className="py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer transition"
              style={{
                background: mode === 'full' ? 'var(--mw-primary-soft)' : 'transparent',
                color: mode === 'full' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
              }}
            >
              Rebalancing Penuh (Pindah Tier)
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex-1">
              <label className="block text-[11px] text-[var(--mw-text-muted)] mb-1">
                {mode === 'deposit'
                  ? 'Nominal Dana Baru Masuk (gajian / bonus / top-up)'
                  : 'Tambahan Dana Baru (opsional, isi 0 untuk hitung saldo saat ini)'}
              </label>
              <input
                type="text"
                value={depositInput}
                onChange={(e) => setDepositInput(e.target.value)}
                placeholder="Mis. 5jt, 2,5jt, atau 0"
                className="w-full px-3 py-2 rounded-xl text-sm font-semibold tab-num bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 sm:pt-4">
              {DEPOSIT_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setDepositInput(chip.raw)}
                  className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[var(--mw-surface-2)] hover:border-[var(--mw-primary)] border border-[var(--mw-border)] text-[var(--mw-text)] cursor-pointer transition"
                >
                  {chip.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setDepositInput('0')}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text-dim)] hover:text-[var(--mw-text)] cursor-pointer"
              >
                0
              </button>
            </div>
          </div>
        </div>

        {/* Recommendation Rows */}
        <div className="space-y-2.5">
          {result.rows.map((row) => {
            const isOver = row.driftPct > 0.5;
            const isUnder = row.driftPct < -0.5;
            const driftBadgeStyle = isOver
              ? { background: 'var(--mw-warn-soft)', color: 'var(--mw-warn)' }
              : isUnder
                ? { background: 'var(--mw-primary-soft)', color: 'var(--mw-primary)' }
                : { background: 'var(--mw-income-soft)', color: 'var(--mw-income)' };

            return (
              <div
                key={row.tier}
                className="p-3.5 rounded-2xl bg-[var(--mw-surface-2)]/70 border border-[var(--mw-border)] space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: row.color }}
                    />
                    <span className="font-bold text-[var(--mw-text)]">{row.shortName}</span>
                    <span className="text-[11px] text-[var(--mw-text-dim)] truncate">
                      {row.subtitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[11px] text-[var(--mw-text-muted)] tab-num">
                      Saat ini <b>{formatPct(row.currentPct)}</b> / Target{' '}
                      <b>{formatPct(row.targetPct)}</b>
                    </span>
                    <span
                      className="px-2 py-0.5 rounded-full text-[10px] font-bold tab-num"
                      style={driftBadgeStyle}
                    >
                      {isOver
                        ? `+${formatPct(row.driftPct)}`
                        : isUnder
                          ? `${formatPct(row.driftPct)}`
                          : 'Pas'}
                    </span>
                  </div>
                </div>

                {/* Progress bar with target marker */}
                <div className="relative h-2 rounded-full bg-[var(--mw-surface-3)] overflow-visible">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.min(100, row.currentPct)}%`, background: row.color }}
                  />
                  <div
                    title={`Target ${formatPct(row.targetPct)}`}
                    className="absolute top-[-2px] bottom-[-2px] w-0.5 rounded-full bg-[var(--mw-text)]/70"
                    style={{ left: `${Math.min(100, Math.max(0, row.targetPct))}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="text-[11px] text-[var(--mw-text-muted)] tab-num">
                    Saldo sekarang: <b className="text-[var(--mw-text)]">{formatIDR(row.currentAmount, privacy)}</b>
                  </div>

                  {mode === 'deposit' ? (
                    parsedDeposit > 0 ? (
                      <div className="flex items-center gap-2 text-right">
                        <span
                          className="px-2.5 py-1 rounded-xl text-xs font-extrabold tab-num"
                          style={{
                            background:
                              row.depositAllocation > 0
                                ? `${row.color}22`
                                : 'var(--mw-surface)',
                            color:
                              row.depositAllocation > 0
                                ? row.color
                                : 'var(--mw-text-dim)',
                          }}
                        >
                          {row.depositAllocation > 0
                            ? `+ Masukkan ${formatIDR(row.depositAllocation, privacy)}`
                            : 'Tahan dulu (Rp0)'}
                        </span>
                        <span className="text-[11px] text-[var(--mw-text-dim)] tab-num hidden sm:inline-flex items-center gap-1">
                          <ArrowRight className="w-3 h-3" />
                          {formatPct(row.afterDepositPct)}
                        </span>
                      </div>
                    ) : (
                      <div className="text-[11px] font-semibold tab-num text-[var(--mw-text-muted)]">
                        {row.driftAmountNow > 0
                          ? `Kelebihan ${formatIDR(row.driftAmountNow, privacy)}`
                          : row.driftAmountNow < 0
                            ? `Kurang ${formatIDR(Math.abs(row.driftAmountNow), privacy)}`
                            : 'Sudah sesuai target'}
                      </div>
                    )
                  ) : (
                    <div className="flex items-center gap-2">
                      <span
                        className="px-2.5 py-1 rounded-xl text-xs font-extrabold tab-num"
                        style={{
                          background:
                            row.fullRebalanceDelta > 0
                              ? 'var(--mw-income-soft)'
                              : row.fullRebalanceDelta < 0
                                ? 'var(--mw-warn-soft)'
                                : 'var(--mw-surface)',
                          color:
                            row.fullRebalanceDelta > 0
                              ? 'var(--mw-income)'
                              : row.fullRebalanceDelta < 0
                                ? 'var(--mw-warn)'
                                : 'var(--mw-text-dim)',
                        }}
                      >
                        {row.fullRebalanceDelta > 0
                          ? `+ Tambah ${formatIDR(row.fullRebalanceDelta, privacy)}`
                          : row.fullRebalanceDelta < 0
                            ? `− Pindahkan ${formatIDR(Math.abs(row.fullRebalanceDelta), privacy)}`
                            : 'Pas (Rp0)'}
                      </span>
                      <span className="text-[11px] text-[var(--mw-text-dim)] tab-num hidden sm:inline">
                        → {formatIDR(row.idealAmountAfter, privacy)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Summary Footer */}
        <div className="p-3 rounded-2xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-[var(--mw-text-muted)]">
            <Scale className="w-3.5 h-3.5 text-[var(--mw-primary)] shrink-0" />
            <span>
              Total Aset Alokasi: <b className="text-[var(--mw-text)] tab-num">{formatIDR(result.currentTotal, privacy)}</b>
              {parsedDeposit > 0 && (
                <>
                  {' '}→ Proyeksi:{' '}
                  <b className="text-[var(--mw-primary)] tab-num">
                    {formatIDR(result.projectedTotal, privacy)}
                  </b>
                </>
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl font-semibold bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text)] hover:border-[var(--mw-primary)] cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
