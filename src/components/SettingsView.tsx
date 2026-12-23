'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FlaskConical,
  HardDrive,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Monitor,
  MonitorSmartphone,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
  Wallet as WalletIcon,
  X,
  Zap,
} from 'lucide-react';
import { DynamicIcon } from '@/components/IconMap';
import { RebalanceCalculatorModal } from '@/components/RebalanceCalculatorModal';
import { useWallet } from '@/context/WalletContext';
import {
  ALLOCATION_TIER_OPTIONS,
  buildGoogleSheetsPayload,
  calculateFinancialAllocation,
  formatIDR,
  getEffectiveProductTier,
  getEffectiveWalletTier,
  parseAmountExpression,
  transactionsToCSV,
} from '@/lib/finance';
import { todayISO, WALLET_GROUP_LABELS, WALLET_GROUP_ORDER } from '@/lib/seed';
import type { AllocationTier, QuickTemplate, ViewModePreference, WalletGroup } from '@/types/finance';

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(data.tabs).forEach(function(tabName) {
    var sheet = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
    sheet.clearContents();
    var rows = data.tabs[tabName];
    if (rows && rows.length > 0) {
      sheet.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
    }
  });
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

export function SettingsView() {
  const {
    authMode,
    supabaseConfigured,
    dataset,
    viewMode,
    setViewMode,
    setTheme,
    togglePrivacyMode,
    setDisplayName,
    updatePassword,
    reopenOnboarding,
    resetLocalData,
    signOut,
    updateSheetsSync,
    triggerSheetsSync,
    loadThreeMonthDummyData,
    removeDummyData,
    walletBalances,
    walletTierOverrides,
    productTierOverrides,
    allocationTierTargets,
    setWalletAllocationTier,
    setProductAllocationTier,
    addWallet,
    updateWallet,
    deleteWallet,
    addTemplate,
    updateTemplate,
    deleteTemplate,
    resetTemplatesToDefault,
  } = useWallet();

  const [nameInput, setNameInput] = useState(dataset.profile.displayName);
  const [confirmReset, setConfirmReset] = useState(false);
  const [rebalanceOpen, setRebalanceOpen] = useState(false);

  // Wallet & Bank management state
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [newWalletName, setNewWalletName] = useState('');
  const [newWalletGroup, setNewWalletGroup] = useState<WalletGroup>('bank');
  const [newWalletOpening, setNewWalletOpening] = useState('');
  const [confirmDeleteWalletId, setConfirmDeleteWalletId] = useState<string | null>(null);

  const handleAddWallet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWalletName.trim()) return;
    const iconByGroup: Record<WalletGroup, string> = {
      cash: 'banknote',
      bank: 'landmark',
      ewallet: 'smartphone',
      emoney: 'credit-card',
      investment: 'trending-up',
      credit: 'credit-card',
    };
    const colorByGroup: Record<WalletGroup, string> = {
      cash: '#10b981',
      bank: '#2563eb',
      ewallet: '#0284c7',
      emoney: '#3b82f6',
      investment: '#1d4ed8',
      credit: '#64748b',
    };
    addWallet({
      name: newWalletName.trim(),
      group: newWalletGroup,
      kind: newWalletGroup === 'credit' ? 'liability' : 'asset',
      openingBalance: parseAmountExpression(newWalletOpening).value,
      openingDate: todayISO(),
      icon: iconByGroup[newWalletGroup],
      color: colorByGroup[newWalletGroup],
      includeInTotal: true,
      hidden: false,
      archived: false,
    });
    setNewWalletName('');
    setNewWalletOpening('');
    setWalletModalOpen(false);
  };

  // Quick Template editor state
  const [tplModalOpen, setTplModalOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<QuickTemplate | null>(null);
  const [tplLabel, setTplLabel] = useState('');
  const [tplType, setTplType] = useState<QuickTemplate['type']>('expense');
  const [tplSubId, setTplSubId] = useState('');
  const [tplWalletId, setTplWalletId] = useState('');
  const [tplToWalletId, setTplToWalletId] = useState('');
  const [tplAmount, setTplAmount] = useState('');
  const [tplNote, setTplNote] = useState('');

  const activeWallets = dataset.wallets.filter((w) => !w.archived && !w.hidden);

  const allocationPreview = useMemo(
    () =>
      calculateFinancialAllocation(
        walletBalances,
        dataset.investmentProducts,
        walletTierOverrides,
        productTierOverrides
      ),
    [walletBalances, dataset.investmentProducts, walletTierOverrides, productTierOverrides]
  );

  const invWalletsWithProducts = useMemo(() => {
    const ids = new Set<string>();
    for (const w of dataset.wallets) {
      if (w.group !== 'investment') continue;
      const prods = dataset.investmentProducts.filter((p) => p.walletId === w.id);
      if (prods.some((p) => p.investedAmount > 0 || p.marketValue > 0)) {
        ids.add(w.id);
      }
    }
    return ids;
  }, [dataset.investmentProducts, dataset.wallets]);

  const allocatableWallets = useMemo(
    () =>
      dataset.wallets.filter(
        (w) =>
          !w.archived &&
          !w.hidden &&
          w.kind !== 'liability' &&
          w.group !== 'credit' &&
          !invWalletsWithProducts.has(w.id)
      ),
    [dataset.wallets, invWalletsWithProducts]
  );

  const walletNameById = useMemo(
    () => new Map(dataset.wallets.map((w) => [w.id, w.name])),
    [dataset.wallets]
  );

  const openCreateTpl = () => {
    const firstExpSub = dataset.subcategories.find((s) => {
      const cat = dataset.categories.find((c) => c.id === s.categoryId);
      return cat?.type === 'expense' && !cat.archived && !s.archived;
    });
    setEditingTpl(null);
    setTplLabel('');
    setTplType('expense');
    setTplSubId(firstExpSub?.id ?? '');
    setTplWalletId(activeWallets[0]?.id ?? '');
    setTplToWalletId(activeWallets[1]?.id ?? activeWallets[0]?.id ?? '');
    setTplAmount('');
    setTplNote('');
    setTplModalOpen(true);
  };

  const openEditTpl = (tpl: QuickTemplate) => {
    setEditingTpl(tpl);
    setTplLabel(tpl.label);
    setTplType(tpl.type);
    setTplSubId(tpl.subcategoryId ?? '');
    setTplWalletId(tpl.walletId);
    setTplToWalletId(tpl.toWalletId ?? '');
    setTplAmount(tpl.amount > 0 ? String(tpl.amount) : '');
    setTplNote(tpl.note ?? '');
    setTplModalOpen(true);
  };

  const handleSaveTpl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplLabel.trim() || !tplWalletId) return;
    const parsedAmt = tplAmount.trim() ? parseAmountExpression(tplAmount).value : 0;
    const payload: Omit<QuickTemplate, 'id'> = {
      label: tplLabel.trim(),
      type: tplType,
      amount: Math.max(0, parsedAmt),
      subcategoryId: tplType === 'transfer' ? null : tplSubId || null,
      walletId: tplWalletId,
      toWalletId: tplType === 'transfer' || tplType === 'saving' ? tplToWalletId || null : null,
      note: tplNote.trim() || tplLabel.trim(),
    };
    if (editingTpl) {
      updateTemplate({ ...payload, id: editingTpl.id });
    } else {
      addTemplate(payload);
    }
    setTplModalOpen(false);
  };

  // Create / Change Password state (also works for Google OAuth accounts!)
  const [fromResetLink] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('set_password') === '1';
  });
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!fromResetLink || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('set_password')) {
      params.delete('set_password');
      const nextUrl = params.toString()
        ? `${window.location.pathname}?${params.toString()}`
        : window.location.pathname;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [fromResetLink]);

  // Google Sheets mirror UI state
  const [webhookInput, setWebhookInput] = useState(dataset.sheetsSync.spreadsheetUrl || '');
  const [syncingSheets, setSyncingSheets] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (newPassword.length < 6) {
      setPwError('Password minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Konfirmasi password tidak cocok. Ketik ulang dengan sama.');
      return;
    }
    setPwBusy(true);
    try {
      const res = await updatePassword(newPassword);
      if (res.error) {
        setPwError(res.error);
      } else {
        setPwSuccess(res.message || 'Password berhasil disimpan!');
        setNewPassword('');
        setConfirmPassword('');
      }
    } finally {
      setPwBusy(false);
    }
  };

  const handleExportAll = () => {
    const csv = transactionsToCSV(
      dataset.transactions,
      dataset.wallets,
      dataset.categories,
      dataset.subcategories
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-wallet-backup-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExport5TabBundle = () => {
    const payload = buildGoogleSheetsPayload(dataset);
    const esc = (v: unknown) => {
      const s = String(v ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const sections = Object.entries(payload.tabs).map(
      ([name, rows]) =>
        `=== TAB: ${name} ===\n${rows.map((r) => r.map(esc).join(',')).join('\n')}`
    );
    const blob = new Blob([sections.join('\n\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `my-wallet-5tab-mirror-${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSheetsSyncNow = async () => {
    setSyncingSheets(true);
    setSyncFeedback(null);
    updateSheetsSync({ spreadsheetUrl: webhookInput.trim() });
    const res = await triggerSheetsSync();
    setSyncFeedback(res.message);
    setSyncingSheets(false);
  };

  const handleCopyScript = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET).catch(() => {});
    }
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2500);
  };

  const viewOptions: {
    value: ViewModePreference;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { value: 'auto', label: 'Otomatis', icon: MonitorSmartphone },
    { value: 'mobile', label: 'Mobile', icon: Smartphone },
    { value: 'desktop', label: 'Desktop', icon: Monitor },
  ];

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-[var(--mw-text)]">
          Settings
        </h1>
        <p className="text-xs text-[var(--mw-text-muted)]">
          Pengaturan tampilan, keamanan password, data dummy 3 bulan, mirror Google Sheets, dan koneksi cloud
        </p>
      </div>

      {/* Dummy 3-Month Data Sandbox */}
      <section className="mw-card rounded-2xl p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[var(--mw-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--mw-text)]">
              Data Dummy 3 Bulan (Uji Coba &amp; Simulasi)
            </h2>
          </div>
          {dataset.profile.isDemoData && (
            <span
              className="px-2.5 py-0.5 rounded-full text-[11px] font-bold"
              style={{ background: 'var(--mw-warn-soft)', color: 'var(--mw-warn)' }}
            >
              Sedang Aktif
            </span>
          )}
        </div>
        <p className="text-[var(--mw-text-muted)] leading-relaxed">
          Muat simulasi 3 bulan transaksi realistis, 5 produk Bibit (PU, Obligasi, Reksa Saham, Saham, SBN), kontribusi pasangan di Wedding, jadwal berulang, dan grafik tren. Bisa dihapus bersih kembali ke 0 dalam 1 klik kapan saja.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={loadThreeMonthDummyData}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--mw-primary)' }}
          >
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Muat Data Dummy 3 Bulan</span>
          </button>
          <button
            type="button"
            onClick={removeDummyData}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 text-red-400 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus Data Dummy (Mulai dari 0)</span>
          </button>
        </div>
      </section>

      {/* Profile & Theme & View Mode */}
      <section className="mw-card rounded-2xl p-5 space-y-4">
        <h2 className="text-sm font-semibold text-[var(--mw-text)]">Profil &amp; Tampilan</h2>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
          <label htmlFor="set-name" className="text-[var(--mw-text-muted)]">
            Nama panggilan
          </label>
          <div className="flex items-center gap-2">
            <input
              id="set-name"
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
            />
            <button
              type="button"
              onClick={() => nameInput.trim() && setDisplayName(nameInput.trim())}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ background: 'var(--mw-primary)' }}
            >
              Simpan
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--mw-border)] text-xs">
          <div>
            <div className="font-medium text-[var(--mw-text)]">Mode Tampilan (Desktop / Mobile)</div>
            <div className="text-[var(--mw-text-muted)]">
              Paksa tampilan Mobile (menu bawah) atau Desktop (sidebar lebar), atau ikuti ukuran layar
            </div>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
            {viewOptions.map((opt) => {
              const Icon = opt.icon;
              const active = viewMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setViewMode(opt.value)}
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-medium cursor-pointer transition"
                  style={{
                    background: active ? 'var(--mw-primary-soft)' : 'transparent',
                    color: active ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
                  }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--mw-border)] text-xs">
          <div>
            <div className="font-medium text-[var(--mw-text)]">Tema Aplikasi</div>
            <div className="text-[var(--mw-text-muted)]">Tema Antigravity Putih &amp; Biru (Default Light)</div>
          </div>
          <div className="inline-flex p-1 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)]">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className="px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-medium cursor-pointer"
              style={{
                background: dataset.profile.theme === 'dark' ? 'var(--mw-primary-soft)' : 'transparent',
                color: dataset.profile.theme === 'dark' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
              }}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className="px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-medium cursor-pointer"
              style={{
                background: dataset.profile.theme === 'light' ? 'var(--mw-primary-soft)' : 'transparent',
                color: dataset.profile.theme === 'light' ? 'var(--mw-primary)' : 'var(--mw-text-muted)',
              }}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-3 border-t border-[var(--mw-border)] text-xs">
          <div>
            <div className="font-medium text-[var(--mw-text)]">Mode Privasi</div>
            <div className="text-[var(--mw-text-muted)]">Samarkan semua nominal Rupiah di layar</div>
          </div>
          <button
            type="button"
            onClick={togglePrivacyMode}
            className="px-3.5 py-2 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] font-semibold text-[var(--mw-text)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {dataset.profile.privacyMode ? (
              <>
                <EyeOff className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
                Aktif
              </>
            ) : (
              <>
                <Eye className="w-3.5 h-3.5" />
                Nonaktif
              </>
            )}
          </button>
        </div>
      </section>

      {/* Manage Wallets & Banks (Add / Delete safely inside Settings) */}
      <section id="manage-wallets" className="mw-card rounded-2xl p-5 space-y-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WalletIcon className="w-4 h-4 text-[var(--mw-primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                Kelola Dompet &amp; Bank
              </h2>
              <p className="text-[var(--mw-text-muted)]">
                Tambah atau hapus bank, e-wallet, dan investasi di sini agar tidak terhapus tidak sengaja di menu Dompet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setWalletModalOpen(true)}
            className="px-3 py-1.5 rounded-xl font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--mw-primary)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Dompet / Bank</span>
          </button>
        </div>

        <div className="space-y-3">
          {WALLET_GROUP_ORDER.filter((g) => g !== 'emoney').map((group) => {
            const walletsInGroup = dataset.wallets.filter((w) => w.group === group && !w.archived);
            if (walletsInGroup.length === 0 && group === 'credit') return null;
            return (
              <div key={group} className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mw-text-muted)]">
                  {WALLET_GROUP_LABELS[group]} ({walletsInGroup.length})
                </div>
                {walletsInGroup.length === 0 ? (
                  <div className="px-3 py-2 rounded-xl bg-[var(--mw-surface-2)]/40 text-[var(--mw-text-dim)]">
                    Belum ada dompet di kategori ini
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--mw-border)] rounded-2xl border border-[var(--mw-border)] bg-[var(--mw-surface-2)]/50">
                    {walletsInGroup.map((w) => {
                      const bal = walletBalances.find((b) => b.wallet.id === w.id)?.balance ?? w.openingBalance;
                      const confirming = confirmDeleteWalletId === w.id;
                      return (
                        <div key={w.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                              style={{ background: `${w.color}20`, color: w.color }}
                            >
                              <DynamicIcon name={w.icon} className="w-3.5 h-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--mw-text)] truncate flex items-center gap-1.5">
                                <span>{w.name}</span>
                                {w.hidden && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text-dim)]">
                                    Tersembunyi
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--mw-text-muted)]">
                                Saldo: {formatIDR(bal, dataset.profile.privacyMode)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {w.group === 'credit' && (
                              <button
                                type="button"
                                onClick={() => updateWallet({ ...w, hidden: !w.hidden })}
                                className="px-2 py-1 rounded-lg bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[11px] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] cursor-pointer"
                              >
                                {w.hidden ? 'Tampilkan' : 'Sembunyikan'}
                              </button>
                            )}
                            {confirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteWallet(w.id);
                                    setConfirmDeleteWalletId(null);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-red-500 text-white font-semibold cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteWalletId(null)}
                                  className="px-2 py-1 rounded-lg bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text-muted)] cursor-pointer"
                                >
                                  Batal
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteWalletId(w.id)}
                                title={`Hapus ${w.name}`}
                                aria-label={`Hapus ${w.name}`}
                                className="p-1.5 rounded-lg bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text-dim)] hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Financial Allocation Tier Settings (Tier 1 / Tier 2 / Tier 3) */}
      <section id="allocation-tiers" className="mw-card rounded-2xl p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--mw-primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                Alokasi Keuangan (Tier 1 / Tier 2 / Tier 3)
              </h2>
              <p className="text-[var(--mw-text-muted)]">
                Pastikan setiap saldo dompet dan produk investasimu masuk ke Tier yang tepat, lalu atur target rasio idealnya
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setRebalanceOpen(true)}
            className="px-3 py-1.5 rounded-xl font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
            style={{ background: 'var(--mw-primary)' }}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>Target &amp; Kalkulator Rebalancing</span>
          </button>
        </div>

        {/* Live 3-Tier Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {allocationPreview.tiers.map((t) => (
            <div
              key={t.tier}
              className="p-3 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] space-y-1"
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--mw-text)] truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ background: t.color }}
                  />
                  <span className="truncate">{t.shortName}</span>
                </span>
                <span className="font-bold tab-num" style={{ color: t.color }}>
                  {t.pct.toFixed(1).replace(/\.0$/, '').replace('.', ',')}%
                </span>
              </div>
              <div className="flex items-center justify-between gap-1 text-[11px] text-[var(--mw-text-dim)]">
                <span className="truncate">{t.subtitle}</span>
                <span className="shrink-0 tab-num">Target {allocationTierTargets[t.tier]}%</span>
              </div>
              <div className="font-bold tab-num text-sm text-[var(--mw-text)]">
                {formatIDR(t.amount, dataset.profile.privacyMode)}
              </div>
            </div>
          ))}
        </div>

        {/* Wallets & Banks Tier Mapping */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mw-text-muted)]">
            Dompet &amp; Bank ({allocatableWallets.length})
          </div>
          {allocatableWallets.length === 0 ? (
            <div className="px-3 py-2 rounded-xl bg-[var(--mw-surface-2)]/40 text-[var(--mw-text-dim)]">
              Tidak ada dompet aktif untuk diatur.
            </div>
          ) : (
            <div className="divide-y divide-[var(--mw-border)] rounded-2xl border border-[var(--mw-border)] bg-[var(--mw-surface-2)]/50">
              {allocatableWallets.map((w) => {
                const bal = walletBalances.find((b) => b.wallet.id === w.id)?.balance ?? w.openingBalance;
                const currentTier = getEffectiveWalletTier(w, walletTierOverrides);
                return (
                  <div
                    key={w.id}
                    className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                        style={{ background: `${w.color}20`, color: w.color }}
                      >
                        <DynamicIcon name={w.icon} className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--mw-text)] truncate">{w.name}</div>
                        <div className="text-[11px] text-[var(--mw-text-muted)] tab-num">
                          {WALLET_GROUP_LABELS[w.group]} · {formatIDR(bal, dataset.profile.privacyMode)}
                        </div>
                      </div>
                    </div>
                    <select
                      aria-label={`Tier untuk ${w.name}`}
                      value={currentTier}
                      onChange={(e) => setWalletAllocationTier(w.id, e.target.value as AllocationTier)}
                      className="w-full sm:w-52 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)] cursor-pointer shrink-0"
                    >
                      {ALLOCATION_TIER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Investment Products Tier Mapping */}
        {dataset.investmentProducts.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mw-text-muted)]">
              Produk Investasi ({dataset.investmentProducts.length})
            </div>
            <div className="divide-y divide-[var(--mw-border)] rounded-2xl border border-[var(--mw-border)] bg-[var(--mw-surface-2)]/50">
              {dataset.investmentProducts.map((prod) => {
                const parentName = walletNameById.get(prod.walletId) ?? 'Investasi';
                const currentTier = getEffectiveProductTier(prod, productTierOverrides);
                return (
                  <div
                    key={prod.id}
                    className="px-3.5 py-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ background: prod.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--mw-text)] truncate">
                          {parentName} · {prod.name}
                        </div>
                        <div className="text-[11px] text-[var(--mw-text-muted)] tab-num">
                          Nilai Pasar: {formatIDR(prod.marketValue, dataset.profile.privacyMode)}
                        </div>
                      </div>
                    </div>
                    <select
                      aria-label={`Tier untuk ${prod.name}`}
                      value={currentTier}
                      onChange={(e) =>
                        setProductAllocationTier(prod.id, e.target.value as AllocationTier)
                      }
                      className="w-full sm:w-52 px-2.5 py-1.5 rounded-xl text-xs font-medium bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)] cursor-pointer shrink-0"
                    >
                      {ALLOCATION_TIER_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Quick Access Templates */}
      <section id="quick-templates" className="mw-card rounded-2xl p-5 space-y-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-[var(--mw-primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                Quick Akses Tambah Transaksi
              </h2>
              <p className="text-[var(--mw-text-muted)]">
                Ubah atau tambah tombol cepat (Jajan, Makan, Belanja, dll.) beserta sub-kategorinya
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={resetTemplatesToDefault}
              title="Reset quick akses ke Jajan, Makan, Belanja"
              className="px-2.5 py-1.5 rounded-xl font-medium bg-[var(--mw-surface-2)] hover:bg-[var(--mw-surface-3)] border border-[var(--mw-border)] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset ke Jajan, Makan, Belanja</span>
            </button>
            <button
              type="button"
              onClick={openCreateTpl}
              className="px-3 py-1.5 rounded-xl font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              style={{ background: 'var(--mw-primary)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah</span>
            </button>
          </div>
        </div>

        {dataset.templates.length === 0 ? (
          <div className="p-3 rounded-xl bg-[var(--mw-surface-2)] text-[var(--mw-text-muted)]">
            Belum ada quick akses. Klik &ldquo;Tambah&rdquo; untuk membuat shortcut baru.
          </div>
        ) : (
          <div className="divide-y divide-[var(--mw-border)] rounded-2xl border border-[var(--mw-border)] bg-[var(--mw-surface-2)]/50">
            {dataset.templates.map((tpl) => {
              const sub = tpl.subcategoryId
                ? dataset.subcategories.find((s) => s.id === tpl.subcategoryId)
                : null;
              const cat = sub
                ? dataset.categories.find((c) => c.id === sub.categoryId)
                : null;
              const w = dataset.wallets.find((wl) => wl.id === tpl.walletId);
              return (
                <div key={tpl.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--mw-text)] truncate">{tpl.label}</div>
                    <div className="text-[11px] text-[var(--mw-text-muted)] truncate">
                      {tpl.type.toUpperCase()}
                      {cat && sub ? ` · ${cat.name} › ${sub.name}` : sub ? ` · ${sub.name}` : ''}
                      {w ? ` · ${w.name}` : ''}
                      {tpl.amount > 0 ? ` · ${formatIDR(tpl.amount, dataset.profile.privacyMode)}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditTpl(tpl)}
                      title="Edit quick akses"
                      className="p-1.5 rounded-lg bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text-muted)] hover:text-[var(--mw-text)] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTemplate(tpl.id)}
                      title="Hapus quick akses"
                      className="p-1.5 rounded-lg bg-[var(--mw-surface)] border border-[var(--mw-border)] text-[var(--mw-text-dim)] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Account Security: Create / Change Password */}
      {authMode === 'supabase' && (
        <section
          className={`mw-card rounded-2xl p-5 space-y-3.5 text-xs ${
            fromResetLink ? 'ring-2 ring-[var(--mw-primary)]' : ''
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[var(--mw-primary)]" />
              <h2 className="text-sm font-semibold text-[var(--mw-text)]">
                Buat / Ubah Password Akun
              </h2>
            </div>
            {dataset.profile.email && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[11px] font-mono text-[var(--mw-text-muted)]">
                {dataset.profile.email}
              </span>
            )}
          </div>

          {fromResetLink && (
            <div
              className="p-2.5 rounded-xl text-xs font-medium"
              style={{ background: 'var(--mw-primary-soft)', color: 'var(--mw-primary)' }}
            >
              Verifikasi email berhasil! Silakan ketik password baru pilihanmu di bawah ini.
            </div>
          )}

          <p className="text-[var(--mw-text-muted)] leading-relaxed">
            Jika sebelumnya kamu masuk lewat <b>Google</b>, buat password di sini agar bisa login
            biasa pakai <b>Email &amp; Password</b> dengan akun dan data yang sama persis.
          </p>

          <form onSubmit={handlePasswordSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="set-new-pw" className="block text-[var(--mw-text-muted)] mb-1">
                  Password Baru
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mw-text-dim)]" />
                  <input
                    id="set-new-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (pwError) setPwError(null);
                    }}
                    placeholder="Minimal 6 karakter"
                    className="w-full pl-9 pr-9 py-2.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--mw-text-dim)] hover:text-[var(--mw-text)] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="set-confirm-pw" className="block text-[var(--mw-text-muted)] mb-1">
                  Konfirmasi Password Baru
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mw-text-dim)]" />
                  <input
                    id="set-confirm-pw"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (pwError) setPwError(null);
                    }}
                    placeholder="Ketik ulang password"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
                  />
                </div>
              </div>
            </div>

            {pwError && (
              <div
                className="p-2.5 rounded-xl text-xs"
                style={{ background: 'var(--mw-expense-soft)', color: 'var(--mw-expense)' }}
              >
                {pwError}
              </div>
            )}
            {pwSuccess && (
              <div
                className="p-2.5 rounded-xl text-xs"
                style={{ background: 'var(--mw-primary-soft)', color: 'var(--mw-primary)' }}
              >
                {pwSuccess}
              </div>
            )}

            <button
              type="submit"
              disabled={pwBusy || !newPassword || !confirmPassword}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              style={{ background: 'var(--mw-primary)' }}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>{pwBusy ? 'Menyimpan...' : 'Simpan Password'}</span>
            </button>
          </form>
        </section>
      )}

      {/* Google Sheets 1-Way Mirror */}
      <section className="mw-card rounded-2xl p-5 space-y-3.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[var(--mw-primary)]" />
            <h2 className="text-sm font-semibold text-[var(--mw-text)]">
              Mirror Otomatis ke Google Sheets (5 Tab)
            </h2>
          </div>
          <span
            className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold"
            style={{
              background:
                dataset.sheetsSync.status === 'connected'
                  ? 'var(--mw-income-soft)'
                  : 'var(--mw-surface-2)',
              color:
                dataset.sheetsSync.status === 'connected'
                  ? 'var(--mw-income)'
                  : 'var(--mw-text-muted)',
            }}
          >
            {dataset.sheetsSync.status === 'connected' ? 'Terhubung' : 'Belum terhubung'}
          </span>
        </div>

        <p className="text-[var(--mw-text-muted)] leading-relaxed">
          Salin cermin 1 arah (read-only) ke 5 tab Google Sheets: <b>Transaksi</b>, <b>Dompet_Bibit</b>, <b>Budget</b>, <b>Goals_Pasangan</b>, dan <b>Ringkasan_Bulanan</b>. Di Google Sheet kamu, buka <i>Extensions → Apps Script</i>, tempel script di bawah, lalu <i>Deploy → Web app (Anyone)</i> dan tempel URL-nya di sini.
        </p>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            value={webhookInput}
            onChange={(e) => setWebhookInput(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="flex-1 px-3 py-2 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
          />
          <button
            type="button"
            disabled={syncingSheets}
            onClick={handleSheetsSyncNow}
            className="px-4 py-2 rounded-xl font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            style={{ background: 'var(--mw-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingSheets ? 'animate-spin' : ''}`} />
            <span>{syncingSheets ? 'Menyinkronkan...' : 'Sync Sekarang'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyScript}
            className="px-3 py-1.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copiedScript ? (
              <>
                <Check className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
                <span>Script Disalin!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Script Google Sheets</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExport5TabBundle}
            className="px-3 py-1.5 rounded-xl bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Snapshot 5 Tab (CSV)</span>
          </button>
        </div>

        {(syncFeedback || dataset.sheetsSync.lastSyncedAt) && (
          <div className="text-[11px] text-[var(--mw-text-dim)]">
            {syncFeedback ? `${syncFeedback} · ` : ''}
            {dataset.sheetsSync.lastSyncedAt
              ? `Terakhir sinkron: ${new Date(dataset.sheetsSync.lastSyncedAt).toLocaleString('id-ID')}`
              : ''}
          </div>
        )}
      </section>

      {/* Storage & Sync Status */}
      <section className="mw-card rounded-2xl p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--mw-text)]">Database &amp; Sinkronisasi</h2>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--mw-surface-2)] text-[var(--mw-text)] font-medium">
            {authMode === 'supabase' ? (
              <>
                <Cloud className="w-3.5 h-3.5 text-[var(--mw-primary)]" />
                Supabase Cloud
              </>
            ) : (
              <>
                <HardDrive className="w-3.5 h-3.5 text-[var(--mw-text-muted)]" />
                Mode Lokal
              </>
            )}
          </span>
        </div>

        {!supabaseConfigured && (
          <p className="text-[var(--mw-text-muted)] leading-relaxed">
            Untuk sinkron antar HP &amp; laptop: jalankan migrasi{' '}
            <code className="font-mono text-[var(--mw-primary)]">supabase/migrations/001_initial_schema.sql</code>{' '}
            di project Supabase-mu, lalu pasang{' '}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> dan{' '}
            <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> di Vercel.
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={handleExportAll}
            className="px-3.5 py-2 rounded-xl bg-[var(--mw-surface-2)] hover:bg-[var(--mw-surface-3)] border border-[var(--mw-border)] text-[var(--mw-text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Backup CSV
          </button>

          <button
            type="button"
            onClick={reopenOnboarding}
            className="px-3.5 py-2 rounded-xl bg-[var(--mw-surface-2)] hover:bg-[var(--mw-surface-3)] border border-[var(--mw-border)] text-[var(--mw-text)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Atur Ulang Saldo Awal
          </button>

          {authMode === 'local' &&
            (confirmReset ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    resetLocalData();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-red-600 text-white font-semibold cursor-pointer"
                >
                  Ya, Reset Semua
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-3 py-2 rounded-xl bg-[var(--mw-surface-2)] text-[var(--mw-text-muted)] cursor-pointer"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="px-3.5 py-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 font-medium cursor-pointer"
              >
                Reset Data Lokal
              </button>
            ))}

          <button
            type="button"
            onClick={signOut}
            className="px-3.5 py-2 rounded-xl bg-[var(--mw-surface-2)] hover:bg-[var(--mw-surface-3)] border border-[var(--mw-border)] text-[var(--mw-text-muted)] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Keluar
          </button>
        </div>
      </section>

      {/* QUICK TEMPLATE MODAL */}
      {tplModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'var(--mw-backdrop)' }}
        >
          <form
            onSubmit={handleSaveTpl}
            className="w-full max-w-md mw-card rounded-3xl p-5 space-y-3.5 animate-sheet-up text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[var(--mw-text)]">
                {editingTpl ? `Edit Quick Akses: ${editingTpl.label}` : 'Tambah Quick Akses'}
              </h2>
              <button
                type="button"
                onClick={() => setTplModalOpen(false)}
                className="p-1.5 rounded-lg bg-[var(--mw-surface-2)] text-[var(--mw-text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-[var(--mw-text-muted)] mb-1">Nama Tombol</label>
              <input
                type="text"
                required
                autoFocus
                value={tplLabel}
                onChange={(e) => setTplLabel(e.target.value)}
                placeholder="Mis. Jajan, Makan, Belanja"
                className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">Tipe Transaksi</label>
                <select
                  value={tplType}
                  onChange={(e) => {
                    const nextType = e.target.value as QuickTemplate['type'];
                    setTplType(nextType);
                    if (nextType !== 'transfer') {
                      const firstSub = dataset.subcategories.find((s) => {
                        const cat = dataset.categories.find((c) => c.id === s.categoryId);
                        return cat?.type === nextType && !cat.archived && !s.archived;
                      });
                      setTplSubId(firstSub?.id ?? '');
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)]"
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                  <option value="saving">Saving</option>
                  <option value="transfer">Transfer</option>
                </select>
              </div>
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">Nominal Default</label>
                <input
                  type="text"
                  value={tplAmount}
                  onChange={(e) => setTplAmount(e.target.value)}
                  placeholder="0 = isi saat catat"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
                />
              </div>
            </div>

            {tplType !== 'transfer' && (
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">
                  Sub-Kategori (Section)
                </label>
                <select
                  value={tplSubId}
                  onChange={(e) => setTplSubId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)]"
                >
                  {dataset.categories
                    .filter((c) => c.type === tplType && !c.archived)
                    .map((cat) => (
                      <optgroup key={cat.id} label={cat.name}>
                        {dataset.subcategories
                          .filter((s) => s.categoryId === cat.id && !s.archived)
                          .map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {cat.name} › {sub.name}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">
                  {tplType === 'transfer' || tplType === 'saving' ? 'Dari Dompet' : 'Dompet'}
                </label>
                <select
                  value={tplWalletId}
                  onChange={(e) => setTplWalletId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)]"
                >
                  {activeWallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              {(tplType === 'transfer' || tplType === 'saving') && (
                <div>
                  <label className="block text-[var(--mw-text-muted)] mb-1">Ke Dompet</label>
                  <select
                    value={tplToWalletId}
                    onChange={(e) => setTplToWalletId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)]"
                  >
                    {activeWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div>
              <label className="block text-[var(--mw-text-muted)] mb-1">Catatan Default</label>
              <input
                type="text"
                value={tplNote}
                onChange={(e) => setTplNote(e.target.value)}
                placeholder="Mis. Jajan sore"
                className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTplModalOpen(false)}
                className="px-4 py-2.5 rounded-xl font-medium bg-[var(--mw-surface-2)] text-[var(--mw-text)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl font-semibold text-white cursor-pointer"
                style={{ background: 'var(--mw-primary)' }}
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {walletModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setWalletModalOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleAddWallet}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[var(--mw-surface)] border border-[var(--mw-border)] p-5 space-y-3.5 text-xs animate-sheet-up"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[var(--mw-text)]">
                Tambah Dompet / Bank Baru
              </h3>
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                className="p-1.5 rounded-lg text-[var(--mw-text-muted)] hover:bg-[var(--mw-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[var(--mw-text-muted)] mb-1">
                Nama Dompet / Bank / Investasi
              </label>
              <input
                type="text"
                required
                autoFocus
                value={newWalletName}
                onChange={(e) => setNewWalletName(e.target.value)}
                placeholder="Mis. Mandiri, SeaBank, Stockbit"
                className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">Kategori</label>
                <select
                  value={newWalletGroup}
                  onChange={(e) => setNewWalletGroup(e.target.value as WalletGroup)}
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)]"
                >
                  {WALLET_GROUP_ORDER.filter((g) => g !== 'emoney').map((g) => (
                    <option key={g} value={g}>
                      {WALLET_GROUP_LABELS[g]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[var(--mw-text-muted)] mb-1">Saldo Awal (Rp)</label>
                <input
                  type="text"
                  value={newWalletOpening}
                  onChange={(e) => setNewWalletOpening(e.target.value)}
                  placeholder="0 atau 500rb"
                  className="w-full px-3 py-2.5 rounded-xl text-sm bg-[var(--mw-surface-2)] border border-[var(--mw-border)] text-[var(--mw-text)] focus:outline-none focus:border-[var(--mw-primary)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWalletModalOpen(false)}
                className="px-4 py-2.5 rounded-xl font-medium bg-[var(--mw-surface-2)] text-[var(--mw-text)] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl font-semibold text-white cursor-pointer"
                style={{ background: 'var(--mw-primary)' }}
              >
                Simpan Dompet
              </button>
            </div>
          </form>
        </div>
      )}

      <RebalanceCalculatorModal open={rebalanceOpen} onClose={() => setRebalanceOpen(false)} />
    </div>
  );
}
