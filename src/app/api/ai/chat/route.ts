import { NextResponse } from 'next/server';
import { answerFinancialQuestion, generateFinancialInsights } from '@/lib/advisor';
import {
  buildMonthlyTrend,
  calculateCategoryBudgets,
  calculateFinancialAllocation,
  calculateGoalProgress,
  calculateMoMComparison,
  calculateNetWorth,
  calculatePeriodSummary,
  calculateWalletBalances,
  filterTransactionsByRange,
  getPeriodRange,
  parseAllocationTierOverrides,
  parseAllocationTierTargets,
} from '@/lib/finance';
import {
  callGeminiGenerateContent,
  CONVERSATIONAL_GEMINI_MODELS,
  type GeminiContent,
} from '@/lib/gemini';
import type { AppDataset } from '@/types/finance';

export const maxDuration = 60;

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

function buildFinancialContext(dataset: AppDataset, now: Date) {
  const curRange = getPeriodRange('this_month', now);
  const curTx = filterTransactionsByRange(dataset.transactions, curRange.start, curRange.end);
  const curSum = calculatePeriodSummary(curTx);
  const mom = calculateMoMComparison(
    dataset.transactions,
    dataset.categories,
    dataset.subcategories,
    now
  );
  const expBudgets = calculateCategoryBudgets(
    dataset.categories,
    dataset.subcategories,
    curTx,
    'expense'
  );
  const incBudgets = calculateCategoryBudgets(
    dataset.categories,
    dataset.subcategories,
    curTx,
    'income'
  );
  const walletBalances = calculateWalletBalances(
    dataset.wallets,
    dataset.transactions,
    dataset.valuations,
    dataset.investmentProducts
  );
  const netWorth = calculateNetWorth(walletBalances);
  const { walletTiers, productTiers } = parseAllocationTierOverrides(dataset.aiMemory?.preferences);
  const tierTargets = parseAllocationTierTargets(dataset.aiMemory?.preferences);
  const allocation = calculateFinancialAllocation(
    walletBalances,
    dataset.investmentProducts,
    walletTiers,
    productTiers
  );
  const insights = generateFinancialInsights(dataset, now);
  const monthlyTrend = buildMonthlyTrend(dataset.transactions, 6, now);

  const subById = new Map(dataset.subcategories.map((s) => [s.id, s]));
  const catById = new Map(dataset.categories.map((c) => [c.id, c]));
  const walletById = new Map(dataset.wallets.map((w) => [w.id, w]));

  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - 3);
  const cutoffIso = cutoff.toISOString().slice(0, 10);

  const recentTransactions = [...dataset.transactions]
    .filter((t) => t.date >= cutoffIso)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60)
    .map((t) => {
      const sub = t.subcategoryId ? subById.get(t.subcategoryId) : undefined;
      const cat = sub ? catById.get(sub.categoryId) : undefined;
      const fromW = walletById.get(t.walletId)?.name ?? '';
      const toW = t.toWalletId ? walletById.get(t.toWalletId)?.name ?? '' : undefined;
      return {
        date: t.date,
        type: t.type,
        category: cat?.name ?? undefined,
        subcategory: sub?.name ?? undefined,
        wallet: fromW,
        toWallet: toW,
        amount: t.amount,
        fee: t.fee || undefined,
        note: t.note || undefined,
      };
    });

  const goals = dataset.goals
    .filter((g) => g.status !== 'archived')
    .map((g) => {
      const prog = calculateGoalProgress(
        g,
        dataset.transactions,
        now,
        dataset.goalContributions,
        dataset.investmentProducts,
        dataset.sharedGoalPeers?.[g.id],
        walletBalances
      );
      return {
        name: g.name,
        isShared: g.isShared,
        targetAmount: g.targetAmount,
        savedTotal: prog.saved,
        mySaved: prog.mySaved,
        partnerSaved: prog.partnerSaved,
        progressPct: prog.pct,
        remaining: prog.remaining,
        deadline: g.deadline,
        monthsLeft: prog.monthsLeft,
        requiredPerMonth: prog.requiredPerMonth,
      };
    });

  return {
    asOfDate: now.toISOString().slice(0, 10),
    displayName: dataset.profile.displayName,
    activeMonthLabel: curRange.label,
    healthScore: {
      score: insights.score,
      label: insights.scoreLabel,
    },
    netWorth,
    allocationTiers: {
      totalAllocated: allocation.total,
      targetRatiosPct: tierTargets,
      tiers: allocation.tiers.map((t) => ({
        tier: t.name,
        subtitle: t.subtitle,
        amount: t.amount,
        pct: t.pct,
        targetPct: tierTargets[t.tier],
        holdings: t.items.map((item) => ({
          name: item.parentName ? `${item.parentName} - ${item.name}` : item.name,
          amount: item.amount,
        })),
      })),
    },
    wallets: walletBalances
      .filter((b) => !b.wallet.archived && !b.wallet.hidden)
      .map((b) => ({
        name: b.wallet.name,
        group: b.wallet.group,
        balance: b.balance,
        costBasis: b.costBasis,
        unrealizedGain: b.unrealizedGain || undefined,
      })),
    investmentProducts: dataset.investmentProducts.map((p) => ({
      wallet: walletById.get(p.walletId)?.name ?? 'Investasi',
      name: p.name,
      assetClass: p.assetClass,
      invested: p.investedAmount,
      marketValue: p.marketValue,
      gain: p.marketValue - p.investedAmount,
    })),
    thisMonthSummary: {
      income: curSum.income,
      expense: curSum.expense,
      savingNet: curSum.savingNet,
      netCashflow: curSum.netCashflow,
      disposableLeft: curSum.disposableLeft,
      savingsRatePct: curSum.savingsRate,
      vsPreviousMonth: {
        previousMonthLabel: mom.previousLabel,
        expensePrev: mom.expense.previous,
        expenseDiff: mom.expense.diff,
        expensePctChange: mom.expense.pct,
        topCategoryChanges: mom.categoryChanges.slice(0, 5),
      },
    },
    expenseByCategoryThisMonth: expBudgets.items
      .filter((i) => i.actual > 0 || (i.effectiveBudget ?? 0) > 0)
      .sort((a, b) => b.actual - a.actual)
      .map((i) => ({
        category: i.category.name,
        actual: i.actual,
        budget: i.effectiveBudget,
        budgetUsedPct: i.pct,
        status: i.status,
        subcategories: i.subStatuses
          .filter((s) => s.actual > 0 || (s.subcategory.monthlyBudget ?? 0) > 0)
          .map((s) => ({
            name: s.subcategory.name,
            actual: s.actual,
            budget: s.subcategory.monthlyBudget,
          })),
      })),
    incomeByCategoryThisMonth: incBudgets.items
      .filter((i) => i.actual > 0)
      .map((i) => ({
        category: i.category.name,
        actual: i.actual,
      })),
    monthlyTrend6Months: monthlyTrend.map((m) => ({
      month: m.label,
      income: m.income,
      expense: m.expense,
      saving: m.saving,
    })),
    goals,
    recurringRules: dataset.recurringRules
      .filter((r) => r.active)
      .map((r) => ({
        label: r.label,
        type: r.type,
        amount: r.amount,
        frequency: r.frequency,
        nextRun: r.nextRun,
      })),
    aiMemoryPatterns: dataset.aiMemory?.patterns ?? [],
    recentTransactions3Months: recentTransactions,
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      question?: string;
      history?: ChatHistoryItem[];
      dataset?: AppDataset;
    };

    const question = (body.question ?? '').trim();
    const dataset = body.dataset;
    const rawHistory = Array.isArray(body.history) ? body.history : [];

    if (!question || !dataset) {
      return NextResponse.json(
        { error: 'Pertanyaan dan data keuangan diperlukan.' },
        { status: 400 }
      );
    }

    const now = new Date();
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    const localFallback = answerFinancialQuestion(question, dataset, now);

    if (!apiKey) {
      return NextResponse.json({
        answer: localFallback.answer,
        topic: localFallback.topic,
        engine: 'local',
        fallbackReason: 'GEMINI_API_KEY belum terpasang di server.',
      });
    }

    const contextPayload = buildFinancialContext(dataset, now);

    const systemInstruction = `Kamu adalah partner diskusi & perencana keuangan pribadi untuk ${dataset.profile.displayName} di aplikasi My Wallet.

PRINSIP KOMUNIKASI (PENTING):
1. Berdiskusilah secara natural, luwes, hangat, jujur, dan cerdas dalam Bahasa Indonesia — BUKAN gaya template/robot.
2. Ikuti alur percakapan sebelumnya (multi-turn). Jika user bertanya lanjutan, menyanggah, meminta simulasi "bagaimana kalau...", membandingkan opsi, atau curhat soal keputusan finansial, tanggapi langsung konteks obrolannya secara fleksibel.
3. Jawab sesuai kebutuhan pertanyaan:
   - Untuk pertanyaan ringan/obrolan singkat, jawab ringkas dalam 1–2 paragraf natural tanpa memaksakan bullet list panjang.
   - Untuk analisis, simulasi angka, atau perbandingan opsi, jabarkan hitungan dengan jelas dan terstruktur (pakai **bold** untuk angka penting atau poin bila membantu keterbacaan).
4. Selalu merujuk pada angka nyata dari DATA KEUANGAN USER di bawah (format Rupiah seperti Rp1.500.000 atau Rp1,5jt). Jangan mengarang data yang tidak ada; jika suatu detail tidak tercatat di data, katakan terus terang dan ajukan asumsi yang masuk akal atau tanyakan ke user.
5. Boleh kritis secara konstruktif (misal mengingatkan risiko jika dana darurat/Tier 1 terlalu tipis, pengeluaran kategori tertentu membengkak, atau target belum sesuai pace), dan bila relevan tutup dengan 1 pertanyaan lanjutan singkat untuk membantu user mengambil keputusan.

DATA KEUANGAN USER SAAT INI (JSON):
${JSON.stringify(contextPayload)}`;

    const sanitizedHistory: GeminiContent[] = rawHistory
      .filter(
        (m): m is ChatHistoryItem =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .slice(-16)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content.trim().slice(0, 4000) }],
      }));

    // Append current user turn (avoid duplicating if caller already appended it at the end)
    const lastHistory = sanitizedHistory[sanitizedHistory.length - 1];
    const contents: GeminiContent[] =
      lastHistory && lastHistory.role === 'user' && lastHistory.parts[0]?.text === question
        ? sanitizedHistory
        : [...sanitizedHistory, { role: 'user', parts: [{ text: question }] }];

    const aiRes = await callGeminiGenerateContent({
      apiKey,
      systemInstruction,
      contents,
      models: CONVERSATIONAL_GEMINI_MODELS,
      thinkingLevel: 'LOW',
      maxOutputTokens: 2048,
      timeoutMs: 25_000,
    });

    if (aiRes.ok && aiRes.text) {
      return NextResponse.json({
        answer: aiRes.text,
        topic: localFallback.topic,
        engine: 'gemini',
        model: aiRes.model,
      });
    }

    return NextResponse.json({
      answer: localFallback.answer,
      topic: localFallback.topic,
      engine: 'local_fallback',
      fallbackReason: aiRes.ok ? 'Respons Gemini kosong' : aiRes.errorSummary,
    });
  } catch {
    return NextResponse.json(
      { error: 'Gagal memproses pertanyaan AI Advisor.' },
      { status: 500 }
    );
  }
}
