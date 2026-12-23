import { describe, expect, it } from 'vitest';
import { answerFinancialQuestion, generateFinancialInsights } from '@/lib/advisor';
import { applyThreeMonthDummyData, clearDummyData } from '@/lib/dummyData';
import {
  applyTargetBudgetToType,
  buildDailyExpenseHeatmap,
  buildNetWorthHistory,
  buildPeriodOptions,
  calculateCategoryBudgets,
  calculateFinancialAllocation,
  calculateGoalProgress,
  calculateMoMComparison,
  calculateNetWorth,
  calculatePeriodSummary,
  calculateTierRebalancing,
  calculateWalletBalances,
  calculateWeeklyExpenseSummary,
  calculateZeroBasedAllocation,
  formatAxisIDR,
  formatIDR,
  generateInviteCode,
  getPeriodRange,
  parseAmountExpression,
} from '@/lib/finance';
import {
  createInitialDataset,
  createSeedCategories,
  createSeedGoals,
  createSeedTemplates,
  createSeedWallets,
} from '@/lib/seed';
import { normalizeSupabaseKey, normalizeSupabaseUrl } from '@/lib/supabase/client';
import type {
  GoalContribution,
  InvestmentProduct,
  SharedGoalPeerData,
  Transaction,
  WalletValuation,
} from '@/types/finance';

describe('parseAmountExpression', () => {
  it('parses plain numbers and Indonesian shorthand', () => {
    expect(parseAmountExpression('25000').value).toBe(25000);
    expect(parseAmountExpression('25rb').value).toBe(25000);
    expect(parseAmountExpression('25k').value).toBe(25000);
    expect(parseAmountExpression('1,5jt').value).toBe(1500000);
    expect(parseAmountExpression('1.5jt').value).toBe(1500000);
  });

  it('evaluates split-bill addition and subtraction expressions', () => {
    expect(parseAmountExpression('45k+12k').value).toBe(57000);
    expect(parseAmountExpression('45000+12000').value).toBe(57000);
    expect(parseAmountExpression('100rb-15rb').value).toBe(85000);
    expect(parseAmountExpression('45k+12k').isExpression).toBe(true);
  });

  it('handles empty or negative-clamped values safely', () => {
    expect(parseAmountExpression('').value).toBe(0);
    expect(parseAmountExpression('10rb-50rb').value).toBe(0);
  });
});

describe('calculateWalletBalances & Net Worth (Blueprint §2)', () => {
  const wallets = createSeedWallets('2026-11-01').map((w) => {
    if (w.id === 'w_jago') return { ...w, openingBalance: 3000000 };
    if (w.id === 'w_gopay') return { ...w, openingBalance: 200000 };
    if (w.id === 'w_bibit') return { ...w, openingBalance: 10000000 };
    return w;
  });

  const txs: Transaction[] = [
    // Income: +3.6jt to Jago
    {
      id: 't1',
      date: '2026-11-01',
      type: 'income',
      subcategoryId: 'sub_inc_gaji',
      walletId: 'w_jago',
      toWalletId: null,
      amount: 3600000,
      fee: 0,
      goalId: null,
      note: 'Gaji Nov',
      createdAt: '2026-11-01T09:00:00Z',
    },
    // Transfer: 500k Jago -> GoPay with Rp2.500 admin fee
    {
      id: 't2',
      date: '2026-11-02',
      type: 'transfer',
      subcategoryId: null,
      walletId: 'w_jago',
      toWalletId: 'w_gopay',
      amount: 500000,
      fee: 2500,
      goalId: null,
      note: 'Top up GoPay',
      createdAt: '2026-11-02T09:00:00Z',
    },
    // Expense: 50k from GoPay
    {
      id: 't3',
      date: '2026-11-03',
      type: 'expense',
      subcategoryId: 'sub_exp_kafe',
      walletId: 'w_gopay',
      toWalletId: null,
      amount: 50000,
      fee: 0,
      goalId: null,
      note: 'Kopi',
      createdAt: '2026-11-03T09:00:00Z',
    },
    // Saving: 600k Jago -> Bibit (linked to Wedding)
    {
      id: 't4',
      date: '2026-11-05',
      type: 'saving',
      subcategoryId: 'sub_sav_wedding',
      walletId: 'w_jago',
      toWalletId: 'w_bibit',
      amount: 600000,
      fee: 0,
      goalId: 'goal_wedding',
      note: 'Wedding',
      createdAt: '2026-11-05T09:00:00Z',
    },
    // Adjustment: +10k to GoPay
    {
      id: 't5',
      date: '2026-11-06',
      type: 'adjustment',
      subcategoryId: null,
      walletId: 'w_gopay',
      toWalletId: null,
      amount: 10000,
      fee: 0,
      goalId: null,
      note: 'Rekonsiliasi',
      createdAt: '2026-11-06T09:00:00Z',
    },
  ];

  it('computes live balances accurately across income, expense, transfer+fee, saving, and adjustment', () => {
    const balances = calculateWalletBalances(wallets, txs);
    const byId = new Map(balances.map((b) => [b.wallet.id, b]));

    // Jago: 3,000,000 + 3,600,000 - 500,000 - 2,500 - 600,000 = 5,497,500
    expect(byId.get('w_jago')?.balance).toBe(5497500);
    // GoPay: 200,000 + 500,000 - 50,000 + 10,000 = 660,000
    expect(byId.get('w_gopay')?.balance).toBe(660000);
    // Bibit: 10,000,000 + 600,000 = 10,600,000
    expect(byId.get('w_bibit')?.balance).toBe(10600000);
  });

  it('excludes transfer principal & saving from Expense, counts transfer fee as Expense, computes Savings Rate', () => {
    const summary = calculatePeriodSummary(txs);
    expect(summary.income).toBe(3600000);
    // Expense = 50,000 (Kafe) + 2,500 (transfer fee). Transfer 500k and Saving 600k are NOT expense!
    expect(summary.expense).toBe(52500);
    expect(summary.savingNet).toBe(600000);
    expect(summary.transferVolume).toBe(500000);
    expect(summary.adjustmentNet).toBe(10000);
    // Savings rate = 600,000 / 3,600,000 = 16.7%
    expect(summary.savingsRate).toBe(16.7);
  });

  it('applies investment market valuation snapshots + subsequent contributions cleanly', () => {
    const valuations: WalletValuation[] = [
      { id: 'v1', walletId: 'w_bibit', date: '2026-11-04', marketValue: 10500000 },
    ];
    const balances = calculateWalletBalances(wallets, txs, valuations);
    const bibit = balances.find((b) => b.wallet.id === 'w_bibit')!;
    // Cost basis = 10,600,000. Valuation on Nov 4 = 10,500,000 + Nov 5 deposit 600,000 = 11,100,000
    expect(bibit.costBasis).toBe(10600000);
    expect(bibit.balance).toBe(11100000);
    expect(bibit.unrealizedGain).toBe(500000);

    const nw = calculateNetWorth(balances);
    expect(nw.investment).toBe(11100000);
    expect(nw.liquid).toBe(5497500 + 660000);
    expect(nw.netWorth).toBe(11100000 + 5497500 + 660000);
  });
});

describe('Budget Interpretasi B & Zero-Based Seed Audit', () => {
  it('matches finalized seed numbers (Income 6jt, Expense 3.425jt, Saving 1.1jt, Surplus +1.475jt)', () => {
    const { categories, subcategories } = createSeedCategories();
    const alloc = calculateZeroBasedAllocation(categories, subcategories);

    expect(alloc.incomeTarget).toBe(6000000);
    expect(alloc.expenseBudget).toBe(3425000);
    expect(alloc.savingBudget).toBe(1100000);
    expect(alloc.unallocated).toBe(1475000);
  });

  it('flags sub-category budget sum exceeding parent cap', () => {
    const { categories, subcategories } = createSeedCategories();
    // Belanja cap is 500k; raise Belanja bulanan to 600k
    const modifiedSubs = subcategories.map((s) =>
      s.id === 'sub_exp_belanja_bulanan' ? { ...s, monthlyBudget: 600000 } : s
    );
    const result = calculateCategoryBudgets(categories, modifiedSubs, [], 'expense');
    const belanja = result.items.find((i) => i.category.id === 'cat_exp_belanja')!;
    expect(belanja.effectiveBudget).toBe(500000);
    expect(belanja.hasSubOverflow).toBe(true);
  });
});

describe('Goal Progress & IDR Formatting', () => {
  it('tracks saving & withdrawal against goals', () => {
    const goals = createSeedGoals();
    const wedding = goals[0];
    const txs: Transaction[] = [
      {
        id: 'g1',
        date: '2026-11-01',
        type: 'saving',
        subcategoryId: 'sub_sav_wedding',
        walletId: 'w_jago',
        toWalletId: 'w_bibit',
        amount: 2000000,
        fee: 0,
        goalId: 'goal_wedding',
        note: '',
        createdAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 'g2',
        date: '2026-11-10',
        type: 'saving_withdrawal',
        subcategoryId: 'sub_sav_wedding',
        walletId: 'w_bibit',
        toWalletId: 'w_jago',
        amount: 500000,
        fee: 0,
        goalId: 'goal_wedding',
        note: '',
        createdAt: '2026-11-10T00:00:00Z',
      },
    ];
    const prog = calculateGoalProgress(wedding, txs, new Date('2026-11-21T00:00:00Z'));
    expect(prog.saved).toBe(1500000);
    expect(prog.pct).toBe(3);
  });

  it('formats IDR with dot separators and masks in privacy mode', () => {
    expect(formatIDR(3600000)).toBe('Rp3.600.000');
    expect(formatIDR(-925000)).toBe('-Rp925.000');
    expect(formatIDR(3600000, true)).toBe('Rp•••••');
  });
});

describe('6-Month Rolling Period Selector & Income Budgets', () => {
  it('only includes past months (up to 6 months back) that have transactions', () => {
    const ref = new Date(2026, 10, 21); // Nov 21, 2026

    // Empty transactions -> only current month and all time
    const emptyOpts = buildPeriodOptions([], ref);
    expect(emptyOpts.map((o) => o.value)).toEqual(['this_month', 'all']);

    // Transactions in Oct 2026, Jul 2026, May 2026, and Jan 2026 (>6 months back)
    const sampleTxs: Transaction[] = ['2026-10-12', '2026-07-04', '2026-05-19', '2026-01-10'].map(
      (date, i) => ({
        id: `p${i}`,
        date,
        type: 'expense',
        subcategoryId: 'sub_exp_kafe',
        walletId: 'w_gopay',
        toWalletId: null,
        amount: 25000,
        fee: 0,
        goalId: null,
        note: '',
        createdAt: `${date}T09:00:00Z`,
      })
    );

    const opts = buildPeriodOptions(sampleTxs, ref);
    expect(opts.map((o) => o.value)).toEqual([
      'this_month',
      'last_month',
      'month:2026-07',
      'month:2026-05',
      'this_year',
      'all',
    ]);

    const range = getPeriodRange('month:2026-05', ref);
    expect(range.start).toBe('2026-05-01');
    expect(range.end).toBe('2026-05-31');
    expect(range.label).toBe('Mei 2026');
  });

  it('calculates income budget progress positively when target is reached', () => {
    const { categories, subcategories } = createSeedCategories();
    const txs: Transaction[] = [
      {
        id: 'inc1',
        date: '2026-11-01',
        type: 'income',
        subcategoryId: 'sub_inc_gaji',
        walletId: 'w_jago',
        toWalletId: null,
        amount: 6000000,
        fee: 0,
        goalId: null,
        note: 'Gaji',
        createdAt: '2026-11-01T09:00:00Z',
      },
    ];
    const res = calculateCategoryBudgets(categories, subcategories, txs, 'income');
    const pemasukan = res.items.find((i) => i.category.id === 'cat_inc_pemasukan')!;
    expect(pemasukan.effectiveBudget).toBe(6000000);
    expect(pemasukan.actual).toBe(6000000);
    expect(pemasukan.pct).toBe(100);
    expect(pemasukan.status).toBe('safe');
  });
});

describe('Phase 2 & 3: Bibit Multi-Product, Shared Wedding Goal, Dummy Data, Analytics & AI Advisor', () => {
  it('generates 3-month dummy data with 5 Bibit products and cleanly removes it back to 0', () => {
    const ref = new Date(2026, 10, 21); // Nov 21, 2026
    const fresh = createInitialDataset('Iza', '2026-11-21');
    const demo = applyThreeMonthDummyData(fresh, ref);

    expect(demo.profile.isDemoData).toBe(true);
    expect(demo.transactions.length).toBeGreaterThan(50);
    expect(demo.investmentProducts.map((p) => p.assetClass)).toEqual([
      'pu',
      'obligasi',
      'reksa_saham',
      'saham',
      'sbn',
    ]);
    expect(demo.goalContributions.length).toBe(3);
    expect(demo.recurringRules.length).toBe(5);

    // Bibit balance aggregates all 5 products: Modal 14.000.000, Market 14.533.000 (+533.000)
    const bals = calculateWalletBalances(
      demo.wallets,
      demo.transactions,
      demo.valuations,
      demo.investmentProducts
    );
    const bibit = bals.find((b) => b.wallet.id === 'w_bibit')!;
    expect(bibit.costBasis).toBe(14000000);
    expect(bibit.balance).toBe(14533000);
    expect(bibit.unrealizedGain).toBe(533000);

    // Clear dummy data back to 0 cleanly
    const cleaned = clearDummyData(demo, ref);
    expect(cleaned.profile.isDemoData).toBe(false);
    expect(cleaned.transactions.length).toBe(0);
    expect(cleaned.goalContributions.length).toBe(0);
    expect(cleaned.recurringRules.length).toBe(0);
    expect(cleaned.investmentProducts.every((p) => p.investedAmount === 0 && p.marketValue === 0)).toBe(true);
  });

  it('computes Shared Wedding Goal progress combining Bibit products + partner contributions without double-counting', () => {
    const ref = new Date(2026, 10, 21);
    const demo = applyThreeMonthDummyData(createInitialDataset('Iza', '2026-11-21'), ref);
    const wedding = demo.goals.find((g) => g.id === 'goal_wedding')!;

    const prog = calculateGoalProgress(
      wedding,
      demo.transactions,
      ref,
      demo.goalContributions,
      demo.investmentProducts
    );
    // All 5 Bibit Wedding products sum to 14.533.000 (product-linked saving txs NOT double-counted)
    expect(prog.mySaved).toBe(14533000);
    // Partner contributions: 4.5jt + 1.25jt + 1.5jt = 7.250.000
    expect(prog.partnerSaved).toBe(7250000);
    expect(prog.saved).toBe(21783000);
    expect(prog.linkedProducts.length).toBe(5);
  });

  it('computes MoM comparison, 84-day expense heatmap, and AI Advisor insights', () => {
    const ref = new Date(2026, 10, 21);
    const demo = applyThreeMonthDummyData(createInitialDataset('Iza', '2026-11-21'), ref);

    const mom = calculateMoMComparison(demo.transactions, demo.categories, demo.subcategories, ref);
    expect(mom.income.current).toBeGreaterThan(0);
    expect(mom.expense.previous).toBeGreaterThan(0);
    expect(mom.categoryChanges.length).toBeGreaterThan(0);

    const heat = buildDailyExpenseHeatmap(demo.transactions, 84, ref);
    expect(heat.length).toBe(84);
    expect(heat.some((d) => d.level >= 3)).toBe(true);

    const report = generateFinancialInsights(demo, ref);
    expect(report.score).toBeGreaterThan(40);
    expect(report.cards.some((c) => c.topic === 'bibit')).toBe(true);
    expect(report.cards.some((c) => c.topic === 'wedding')).toBe(true);

    const bibitAns = answerFinancialQuestion('Evaluasi portofolio Bibit PU Obligasi SBN', demo, ref);
    expect(bibitAns.topic).toBe('bibit');
    expect(bibitAns.answer).toContain('Pasar Uang');
    expect(bibitAns.answer).toContain('SBN');
  });

  it('normalizes Supabase URLs copied from Data API (/rest/v1) and trims API keys', () => {
    expect(normalizeSupabaseUrl('https://abcdef123456.supabase.co/rest/v1')).toBe(
      'https://abcdef123456.supabase.co'
    );
    expect(normalizeSupabaseUrl('  https://abcdef123456.supabase.co/auth/v1/callback  ')).toBe(
      'https://abcdef123456.supabase.co'
    );
    expect(normalizeSupabaseUrl('abcdef123456.supabase.co/rest/v1/')).toBe(
      'https://abcdef123456.supabase.co'
    );
    expect(normalizeSupabaseUrl('')).toBeNull();
    expect(normalizeSupabaseKey('  sb_publishable_xyz  ')).toBe('sb_publishable_xyz');
  });

  it('splits mixed supermarket receipts by category with exact proportional tax/discount reconciliation', async () => {
    const {
      buildReceiptTransactions,
      calculateReceiptTotals,
      matchSubcategoryFallback,
      matchWalletHint,
    } = await import('@/lib/receipt');
    const ds = createInitialDataset('Iza', '2026-11-23');
    const kafeSub = ds.subcategories.find((s) => s.name === 'Kafe')!.id;
    const belSub = ds.subcategories.find((s) => s.name === 'Belanja bulanan')!.id;
    const obatSub = ds.subcategories.find((s) => s.name === 'Obat')!.id;

    const draft = {
      merchant: 'Indomaret',
      date: '2026-11-23',
      walletHint: 'GOPAY QRIS',
      suggestedWalletId: null,
      items: [
        { id: '1', name: 'Point Coffee Latte', qty: 1, price: 25000, subcategoryId: kafeSub },
        { id: '2', name: 'Sabun Lifebuoy', qty: 1, price: 32500, subcategoryId: belSub },
        { id: '3', name: 'Tisu Paseo', qty: 1, price: 17500, subcategoryId: belSub },
        { id: '4', name: 'Tolak Angin Box', qty: 1, price: 25000, subcategoryId: obatSub },
      ],
      taxOrService: 3333,
      discount: 10000,
      reportedTotal: 93333,
    };

    const totals = calculateReceiptTotals(draft.items, draft.taxOrService, draft.discount, draft.reportedTotal);
    expect(totals.itemsSubtotal).toBe(100000);
    expect(totals.grandTotal).toBe(93333);
    expect(totals.diffFromReported).toBe(0);

    // Split mode must produce 3 transactions whose sum equals grandTotal EXACTLY (zero Rp1 drift)
    const splitTxs = buildReceiptTransactions(draft, {
      mode: 'split_by_category',
      walletId: 'w_gopay',
      primarySubcategoryId: belSub,
      fallbackSubcategoryId: belSub,
    });
    expect(splitTxs.length).toBe(3);
    expect(splitTxs.reduce((s, t) => s + t.amount, 0)).toBe(93333);

    // Single mode produces 1 transaction with full grandTotal and itemized note
    const singleTxs = buildReceiptTransactions(draft, {
      mode: 'single',
      walletId: 'w_gopay',
      primarySubcategoryId: belSub,
      fallbackSubcategoryId: belSub,
    });
    expect(singleTxs.length).toBe(1);
    expect(singleTxs[0].amount).toBe(93333);
    expect(singleTxs[0].note).toContain('Indomaret');

    // Wallet hint and fallback categorization
    expect(matchWalletHint('GOPAY QRIS', ds.wallets)).toBe(
      ds.wallets.find((w) => w.name === 'GoPay')!.id
    );
    expect(matchSubcategoryFallback('Es Kopi Susu Fore', ds.categories, ds.subcategories)).toBe(
      kafeSub
    );
    expect(matchSubcategoryFallback('Apotek Kimia Farma Vitamin C', ds.categories, ds.subcategories)).toBe(
      obatSub
    );
  });

  it('generates unambiguous unique invite codes and keeps cross-account Shared Goals 100% symmetrical', () => {
    const codes = new Set(Array.from({ length: 20 }, () => generateInviteCode()));
    expect(codes.size).toBe(20);
    for (const c of codes) {
      expect(c).toMatch(/^MW-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{2}$/);
    }

    const goal = { ...createSeedGoals()[0], ownerId: 'user_owner', isShared: true };
    const ref = new Date('2026-11-25T00:00:00Z');

    // Owner's Bibit products (5.2jt + 3.1jt = 8.3jt; modal 8jt; gain +300k)
    const ownerProducts: InvestmentProduct[] = [
      {
        id: 'p_own_pu',
        ownerId: 'user_owner',
        walletId: 'w_bibit_own',
        goalId: goal.id,
        name: 'Pasar Uang (PU)',
        assetClass: 'pu',
        investedAmount: 5000000,
        marketValue: 5200000,
        color: '#10b981',
        updatedAt: '2026-11-25',
        sortOrder: 1,
      },
      {
        id: 'p_own_ob',
        ownerId: 'user_owner',
        walletId: 'w_bibit_own',
        goalId: goal.id,
        name: 'Obligasi',
        assetClass: 'obligasi',
        investedAmount: 3000000,
        marketValue: 3100000,
        color: '#14b8a6',
        updatedAt: '2026-11-25',
        sortOrder: 2,
      },
    ];

    // Owner's saving txs: 1jt non-product (counted) + 500k linked to p_own_pu (NOT double-counted)
    const ownerTxs: Transaction[] = [
      {
        id: 'tx_o1',
        date: '2026-11-10',
        type: 'saving',
        subcategoryId: null,
        walletId: 'w_jago',
        toWalletId: 'w_bibit_own',
        amount: 1000000,
        fee: 0,
        goalId: goal.id,
        investmentProductId: null,
        note: 'Tabungan cash wedding',
        createdAt: '2026-11-10T09:00:00Z',
      },
      {
        id: 'tx_o2',
        date: '2026-11-12',
        type: 'saving',
        subcategoryId: null,
        walletId: 'w_jago',
        toWalletId: 'w_bibit_own',
        amount: 500000,
        fee: 0,
        goalId: goal.id,
        investmentProductId: 'p_own_pu',
        note: 'Top up PU',
        createdAt: '2026-11-12T09:00:00Z',
      },
    ];

    // Partner's Bibit product (4.15jt; modal 4jt; gain +150k) + 500k non-product tx + 2jt manual contrib
    const partnerProducts: InvestmentProduct[] = [
      {
        id: 'p_part_sbn',
        ownerId: 'user_partner',
        walletId: 'w_bibit_partner',
        goalId: goal.id,
        name: 'SBN',
        assetClass: 'sbn',
        investedAmount: 4000000,
        marketValue: 4150000,
        color: '#38bdf8',
        updatedAt: '2026-11-25',
        sortOrder: 1,
      },
    ];

    const partnerTxs: Transaction[] = [
      {
        id: 'tx_p1',
        date: '2026-11-15',
        type: 'saving',
        subcategoryId: null,
        walletId: 'w_bca_partner',
        toWalletId: 'w_bibit_partner',
        amount: 500000,
        fee: 0,
        goalId: goal.id,
        investmentProductId: null,
        note: 'Setoran bank',
        createdAt: '2026-11-15T09:00:00Z',
      },
    ];

    const manualContribs: GoalContribution[] = [
      {
        id: 'c1',
        goalId: goal.id,
        contributorUserId: 'user_partner',
        contributorName: 'Ayu',
        isPartner: true,
        amount: 2000000,
        date: '2026-11-18',
        productName: 'Pasar Uang (PU)',
        note: 'Bonus',
      },
    ];

    const peerSeenByOwner: SharedGoalPeerData = {
      goalId: goal.id,
      ownerId: 'user_owner',
      ownerName: 'Iza',
      memberId: 'user_partner',
      memberName: 'Ayu',
      sharePercent: 50,
      viewerRole: 'owner',
      peerProducts: partnerProducts,
      peerTxSaved: 500000,
    };

    const peerSeenByPartner: SharedGoalPeerData = {
      goalId: goal.id,
      ownerId: 'user_owner',
      ownerName: 'Iza',
      memberId: 'user_partner',
      memberName: 'Ayu',
      sharePercent: 50,
      viewerRole: 'member',
      peerProducts: ownerProducts,
      peerTxSaved: 1000000,
    };

    const ownerView = calculateGoalProgress(
      { ...goal, sharedRole: 'owner' },
      ownerTxs,
      ref,
      manualContribs,
      ownerProducts,
      peerSeenByOwner
    );

    const partnerView = calculateGoalProgress(
      { ...goal, sharedRole: 'member', ownerName: 'Iza' },
      partnerTxs,
      ref,
      manualContribs,
      partnerProducts,
      peerSeenByPartner
    );

    // Owner sees: mySaved = 9.3jt, partnerSaved = 6.65jt, total = 15.95jt
    expect(ownerView.mySaved).toBe(9300000);
    expect(ownerView.partnerSaved).toBe(6650000);
    expect(ownerView.saved).toBe(15950000);
    expect(ownerView.peerLinkedProducts.length).toBe(1);
    expect(ownerView.partnerMarketGain).toBe(150000);

    // Partner sees exact mirror: mySaved = 6.65jt, partnerSaved = 9.3jt, total = 15.95jt
    expect(partnerView.mySaved).toBe(6650000);
    expect(partnerView.partnerSaved).toBe(9300000);
    expect(partnerView.saved).toBe(ownerView.saved);
    expect(partnerView.peerLinkedProducts.length).toBe(2);
    expect(partnerView.partnerMarketGain).toBe(300000);
  });

  it('supports existing-balance allocations and auto-synced wallet goals with zero double-counting', () => {
    const ref = new Date('2026-11-30T00:00:00Z');
    const wallets = createSeedWallets('2026-11-01').map((w) => {
      if (w.id === 'w_jago') return { ...w, openingBalance: 4000000 };
      if (w.id === 'w_bca') return { ...w, openingBalance: 2000000 };
      return w;
    });

    const darurat = {
      ...createSeedGoals()[1],
      walletId: 'w_jago',
      syncWalletBalance: true,
    };

    const txs: Transaction[] = [
      // Saving 1jt from BCA -> Jago (already reflected inside Jago live balance of 5jt!)
      {
        id: 'tx_sync_1',
        date: '2026-11-10',
        type: 'saving',
        subcategoryId: 'sub_sav_darurat',
        walletId: 'w_bca',
        toWalletId: 'w_jago',
        amount: 1000000,
        fee: 0,
        goalId: darurat.id,
        note: 'Top up dana darurat ke Jago',
        createdAt: '2026-11-10T09:00:00Z',
      },
      // Saving 500k to another wallet (Tunai) tagged to Darurat -> still counted!
      {
        id: 'tx_other_1',
        date: '2026-11-12',
        type: 'saving',
        subcategoryId: 'sub_sav_darurat',
        walletId: 'w_bca',
        toWalletId: 'w_tunai',
        amount: 500000,
        fee: 0,
        goalId: darurat.id,
        note: 'Cadangan tunai',
        createdAt: '2026-11-12T09:00:00Z',
      },
    ];

    const balances = calculateWalletBalances(wallets, txs);
    // Jago live balance = 4jt opening + 1jt saving = 5jt
    expect(balances.find((b) => b.wallet.id === 'w_jago')?.balance).toBe(5000000);

    // Existing allocation (isPartner: false) of 750k from BCA without creating a transaction
    const existingAlloc: GoalContribution[] = [
      {
        id: 'alloc_1',
        goalId: darurat.id,
        contributorUserId: 'user_owner',
        contributorName: 'Iza',
        isPartner: false,
        amount: 750000,
        date: '2026-11-30',
        productName: 'Saldo BCA',
        note: 'Alokasi saldo eksisting',
      },
    ];

    const prog = calculateGoalProgress(
      darurat,
      txs,
      ref,
      existingAlloc,
      [],
      undefined,
      balances
    );

    // Total = 5jt (auto-synced Jago, tx_sync_1 NOT double-counted) + 500k (tx_other_1) + 750k (existing alloc) = 6.25jt
    expect(prog.syncedWallet?.walletName).toBe('Jago');
    expect(prog.syncedWallet?.balance).toBe(5000000);
    expect(prog.mySaved).toBe(6250000);
    expect(prog.saved).toBe(6250000);
  });
});

describe('Weekly Monday–Sunday Expense, Custom Seeds & Budget Scaling', () => {
  it('computes Monday-to-Sunday weekly expense summary accurately', () => {
    // 2026-12-06 is Sunday; its Monday is 2026-11-30
    const refSunday = new Date(2026, 11, 6);
    const txs: Transaction[] = [
      {
        id: 'w0',
        date: '2026-11-29', // Previous Sunday -> excluded
        type: 'expense',
        subcategoryId: 'sub_exp_makan_pokok',
        walletId: 'w_gopay',
        toWalletId: null,
        amount: 90000,
        fee: 0,
        goalId: null,
        note: 'Minggu lalu',
        createdAt: '2026-11-29T10:00:00Z',
      },
      {
        id: 'w1',
        date: '2026-11-30', // Monday -> included
        type: 'expense',
        subcategoryId: 'sub_exp_makan_pokok',
        walletId: 'w_gopay',
        toWalletId: null,
        amount: 45000,
        fee: 0,
        goalId: null,
        note: 'Senin',
        createdAt: '2026-11-30T10:00:00Z',
      },
      {
        id: 'w2',
        date: '2026-12-03', // Thursday transfer with fee -> only fee 2500 counted
        type: 'transfer',
        subcategoryId: null,
        walletId: 'w_jago',
        toWalletId: 'w_gopay',
        amount: 200000,
        fee: 2500,
        goalId: null,
        note: 'Topup',
        createdAt: '2026-12-03T10:00:00Z',
      },
      {
        id: 'w3',
        date: '2026-12-06', // Today (Sunday) -> included in week & todayTotal
        type: 'expense',
        subcategoryId: 'sub_exp_jajanan',
        walletId: 'w_tunai',
        toWalletId: null,
        amount: 30000,
        fee: 0,
        goalId: null,
        note: 'Jajan',
        createdAt: '2026-12-06T10:00:00Z',
      },
    ];

    const weekly = calculateWeeklyExpenseSummary(txs, refSunday);
    expect(weekly.startISO).toBe('2026-11-30');
    expect(weekly.endISO).toBe('2026-12-06');
    expect(weekly.total).toBe(77500);
    expect(weekly.todayTotal).toBe(30000);
    expect(weekly.count).toBe(2);
  });

  it('scales expense & saving budgets to exact targets and supports clearing to 0', () => {
    const { categories, subcategories } = createSeedCategories();
    const expScaled = applyTargetBudgetToType(categories, subcategories, 'expense', 2500000);
    const savScaled = applyTargetBudgetToType(
      expScaled.categories,
      expScaled.subcategories,
      'saving',
      1500000
    );
    const alloc = calculateZeroBasedAllocation(savScaled.categories, savScaled.subcategories);
    expect(alloc.expenseBudget).toBe(2500000);
    expect(alloc.savingBudget).toBe(1500000);

    const cleared = applyTargetBudgetToType(savScaled.categories, savScaled.subcategories, 'expense', 0);
    const allocCleared = calculateZeroBasedAllocation(cleared.categories, cleared.subcategories);
    expect(allocCleared.expenseBudget).toBe(0);
  });

  it('uses updated default wallets (without BNI/DANA/LinkAja/OVO/e-money) and Jajan/Makan/Belanja templates', () => {
    const walletNames = createSeedWallets().map((w) => w.name);
    expect(walletNames).not.toContain('BNI');
    expect(walletNames).not.toContain('DANA');
    expect(walletNames).not.toContain('LinkAja');
    expect(walletNames).not.toContain('OVO');
    expect(walletNames).not.toContain('Mandiri e-money');
    expect(walletNames).toContain('Jago');
    expect(walletNames).toContain('Mandiri');
    expect(walletNames).toContain('GoPay');

    const tplLabels = createSeedTemplates().map((t) => t.label);
    expect(tplLabels).toEqual(['Jajan', 'Makan', 'Belanja']);
  });
});

describe('formatAxisIDR & calculateFinancialAllocation', () => {
  it('formats chart Y-axis ticks cleanly as jt/rb/M instead of 5000rb', () => {
    expect(formatAxisIDR(0)).toBe('0');
    expect(formatAxisIDR(500_000)).toBe('500rb');
    expect(formatAxisIDR(1_500_000)).toBe('1,5jt');
    expect(formatAxisIDR(5_000_000)).toBe('5jt');
    expect(formatAxisIDR(1_200_000_000)).toBe('1,2M');
  });

  it('allocates wallets and investment products into Tier 1 / 2 / 3 with overrides and no double counting', () => {
    const wallets = createSeedWallets('2026-12-01').map((w) => {
      if (w.id === 'w_jago') return { ...w, openingBalance: 5_000_000 };
      if (w.id === 'w_bibit') return { ...w, openingBalance: 0 };
      return w;
    });
    const products: InvestmentProduct[] = [
      {
        id: 'p_ob',
        walletId: 'w_bibit',
        goalId: null,
        name: 'Obligasi',
        assetClass: 'obligasi',
        investedAmount: 3_000_000,
        marketValue: 3_000_000,
        color: '#10b981',
        updatedAt: '2026-12-01',
        sortOrder: 1,
      },
      {
        id: 'p_sh',
        walletId: 'w_bibit',
        goalId: null,
        name: 'Saham',
        assetClass: 'saham',
        investedAmount: 2_000_000,
        marketValue: 2_000_000,
        color: '#f59e0b',
        updatedAt: '2026-12-01',
        sortOrder: 2,
      },
    ];
    const balances = calculateWalletBalances(wallets, [], [], products);
    const alloc = calculateFinancialAllocation(balances, products);
    expect(alloc.total).toBe(10_000_000);
    expect(alloc.tiers.find((t) => t.tier === 'tier1')?.amount).toBe(5_000_000);
    expect(alloc.tiers.find((t) => t.tier === 'tier1')?.pct).toBe(50);
    expect(alloc.tiers.find((t) => t.tier === 'tier2')?.amount).toBe(3_000_000);
    expect(alloc.tiers.find((t) => t.tier === 'tier2')?.pct).toBe(30);
    expect(alloc.tiers.find((t) => t.tier === 'tier3')?.amount).toBe(2_000_000);
    expect(alloc.tiers.find((t) => t.tier === 'tier3')?.pct).toBe(20);

    // Override Jago to tier2 and exclude Saham (none)
    const overridden = calculateFinancialAllocation(
      balances,
      products,
      { w_jago: 'tier2' },
      { p_sh: 'none' }
    );
    expect(overridden.total).toBe(8_000_000);
    expect(overridden.tiers.find((t) => t.tier === 'tier1')?.amount).toBe(0);
    expect(overridden.tiers.find((t) => t.tier === 'tier2')?.amount).toBe(8_000_000);
    expect(overridden.tiers.find((t) => t.tier === 'tier2')?.pct).toBe(100);
    expect(overridden.tiers.find((t) => t.tier === 'tier3')?.amount).toBe(0);
  });

  it('computes buy-only deposit allocation and full rebalancing accurately', () => {
    const wallets = createSeedWallets('2026-12-01').map((w) => {
      if (w.id === 'w_jago') return { ...w, openingBalance: 6_000_000 };
      if (w.id === 'w_bibit') return { ...w, openingBalance: 0 };
      return w;
    });
    const products: InvestmentProduct[] = [
      {
        id: 'p_ob',
        walletId: 'w_bibit',
        goalId: null,
        name: 'Obligasi',
        assetClass: 'obligasi',
        investedAmount: 3_000_000,
        marketValue: 3_000_000,
        color: '#10b981',
        updatedAt: '2026-12-01',
        sortOrder: 1,
      },
      {
        id: 'p_sh',
        walletId: 'w_bibit',
        goalId: null,
        name: 'Saham',
        assetClass: 'saham',
        investedAmount: 1_000_000,
        marketValue: 1_000_000,
        color: '#f59e0b',
        updatedAt: '2026-12-01',
        sortOrder: 2,
      },
    ];
    const balances = calculateWalletBalances(wallets, [], [], products);
    const alloc = calculateFinancialAllocation(balances, products);
    // Current: Tier 1 = 6jt (60%), Tier 2 = 3jt (30%), Tier 3 = 1jt (10%), Total = 10jt
    // Target: 30 / 40 / 30 with +5jt deposit (projected 15jt -> ideal 4.5jt / 6jt / 4.5jt)
    // Tier 1 is overweight even at 15jt (shortfall 0), Tier 2 shortfall = 3jt, Tier 3 shortfall = 3.5jt
    const rebal = calculateTierRebalancing(alloc, { tier1: 30, tier2: 40, tier3: 30 }, 5_000_000);
    expect(rebal.projectedTotal).toBe(15_000_000);
    const r1 = rebal.rows.find((r) => r.tier === 'tier1')!;
    const r2 = rebal.rows.find((r) => r.tier === 'tier2')!;
    const r3 = rebal.rows.find((r) => r.tier === 'tier3')!;
    expect(r1.depositAllocation).toBe(0);
    expect(r1.depositAllocation + r2.depositAllocation + r3.depositAllocation).toBe(5_000_000);
    expect(r3.depositAllocation).toBeGreaterThan(r2.depositAllocation);
    expect(r1.fullRebalanceDelta).toBe(-1_500_000);
    expect(r2.fullRebalanceDelta).toBe(3_000_000);
    expect(r3.fullRebalanceDelta).toBe(3_500_000);
  });

  it('reconstructs Net Worth history backwards with latest month matching live balance', () => {
    const wallets = createSeedWallets('2026-10-01').map((w) => {
      if (w.id === 'w_jago') return { ...w, openingBalance: 2_000_000 };
      return w;
    });
    const txs: Transaction[] = [
      {
        id: 't1',
        date: '2026-11-15',
        type: 'income',
        subcategoryId: 'sub_inc_gaji',
        walletId: 'w_jago',
        toWalletId: null,
        amount: 3_000_000,
        fee: 0,
        goalId: null,
        note: 'Gaji Nov',
        createdAt: '2026-11-15T09:00:00Z',
      },
      {
        id: 't2',
        date: '2026-12-10',
        type: 'expense',
        subcategoryId: 'sub_exp_makan',
        walletId: 'w_jago',
        toWalletId: null,
        amount: 1_000_000,
        fee: 0,
        goalId: null,
        note: 'Makan Des',
        createdAt: '2026-12-10T09:00:00Z',
      },
    ];
    const hist = buildNetWorthHistory(wallets, txs, [], [], 3, new Date('2026-12-23T00:00:00'));
    expect(hist).toHaveLength(3);
    expect(hist[0].netWorth).toBe(2_000_000); // Oct end
    expect(hist[1].netWorth).toBe(5_000_000); // Nov end (+3jt)
    expect(hist[2].netWorth).toBe(4_000_000); // Dec live (-1jt)
  });
});


