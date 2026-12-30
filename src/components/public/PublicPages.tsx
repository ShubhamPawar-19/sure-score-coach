import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Lock,
  CheckCircle2,
  FileText,
  Scale,
  TrendingUp,
} from 'lucide-react';
import type { AppRoute } from '../../types/api.ts';

interface PublicLayoutProps {
  route: AppRoute;
  onNavigate: (r: AppRoute) => void;
  onSignIn: () => void;
  isAuthenticated: boolean;
  children: React.ReactNode;
}

export function PublicLayout({
  route,
  onNavigate,
  onSignIn,
  isAuthenticated,
  children,
}: PublicLayoutProps) {
  return (
    <div className="min-h-screen bg-[#F8F9F7] text-[#202925] flex flex-col">
      <header className="sticky top-0 z-30 h-14 border-b border-[#E3E7E4] bg-[#F8F9F7]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-full max-w-[1160px] items-center justify-between gap-6 px-4 sm:px-8">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-display text-[15px] font-semibold tracking-tight text-[#153B32] whitespace-nowrap shrink-0"
          >
            Sure Score Coach
          </button>

          <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#707B75]">
            <button
              type="button"
              onClick={() => {
                onNavigate('/');
                setTimeout(
                  () => document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' }),
                  50
                );
              }}
              className="hover:text-[#153B32] transition-colors whitespace-nowrap shrink-0"
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/credit-health-check')}
              className={`hover:text-[#153B32] transition-colors whitespace-nowrap shrink-0 ${route === '/credit-health-check' ? 'text-[#153B32]' : ''
                }`}
            >
              Health check
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className={`hover:text-[#153B32] transition-colors whitespace-nowrap shrink-0 ${route === '/privacy' ? 'text-[#153B32]' : ''
                }`}
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/about')}
              className={`hover:text-[#153B32] transition-colors whitespace-nowrap shrink-0 ${route === '/about' ? 'text-[#153B32]' : ''
                }`}
            >
              About
            </button>
          </nav>

          <button
            type="button"
            onClick={isAuthenticated ? () => onNavigate('/dashboard') : onSignIn}
            className="btn-primary !py-1.5 !px-3.5 !text-[13px] shrink-0"
          >
            {isAuthenticated ? 'Open dashboard' : 'Sign in'}
          </button>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-[#E3E7E4] bg-white">
        <div className="mx-auto flex max-w-[1160px] flex-col gap-6 px-4 py-10 sm:px-8 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-display text-sm font-semibold text-[#153B32]">Sure Score Coach</p>
            <p className="mt-1 text-xs text-[#707B75]">
              Understand your credit. Take control. Improve with confidence.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#707B75]">
            <button
              type="button"
              onClick={() => onNavigate('/credit-health-check')}
              className="hover:text-[#153B32]"
            >
              Health check
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/about')}
              className="hover:text-[#153B32]"
            >
              About
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy')}
              className="hover:text-[#153B32]"
            >
              Privacy policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/terms')}
              className="hover:text-[#153B32]"
            >
              Terms
            </button>
            <span className="text-[#929A95]">Sure Financial · India</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

const FAQS = [
  {
    q: 'Does Sure Score Coach guarantee a specific credit score increase?',
    a: 'No. Credit bureaus such as CIBIL, Experian, CRIF High Mark, and Equifax maintain confidential scoring formulas. Sure Score Coach helps you spot verifiable issues, lower avoidable risks over time, and track reported changes honestly without guaranteeing point gains.',
  },
  {
    q: 'Do I need to enter my PAN, Aadhaar, or bank password?',
    a: 'No. Onboarding and the free Credit Health Check never ask for PAN, Aadhaar, OTPs, or banking passwords. You can explore the full platform using clearly labelled fictional demo data before uploading a report PDF or entering accounts manually.',
  },
  {
    q: 'Does Sure Score Coach submit disputes to credit bureaus automatically?',
    a: 'Not without an authorized bureau integration. Our Disputes workspace organizes your statement evidence, generates a structured summary, and links directly to the official lender grievance desk or CIBIL dispute resolution portal so you stay in control.',
  },
  {
    q: 'How is credit utilization calculated here?',
    a: 'We divide combined active revolving outstanding balances (credit cards and overdrafts) by combined reported revolving limits. Installment loans like personal or home loans are excluded, and missing limits are never silently converted to zero.',
  },
];

function ProductInterfacePreview({
  onExplore,
}: {
  onExplore: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-[12px] border border-[#CFD5D1] bg-white shadow-[0_8px_28px_-16px_rgba(21,59,50,0.18)]">
      {/* Preview Window Header */}
      <div className="flex items-center justify-between border-b border-[#E3E7E4] bg-[#F8F9F7] px-4 py-2.5 text-[11px] text-[#707B75]">
        <span className="font-medium text-[#202925]">Credit Health Overview</span>
        <span className="font-medium text-[#9A5B13]">Fictional demo preview · Rahul Sharma</span>
      </div>

      <div className="p-5 sm:p-6 space-y-5">
        {/* Top Score Row */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#E3E7E4] pb-5">
          <div className="space-y-1.5">
            <p className="text-[11px] text-[#707B75]">CIBIL · Range 300–900 · Demo snapshot</p>
            <div className="flex items-baseline gap-2.5">
              <span className="font-mono text-4xl font-semibold leading-none tracking-tight text-[#153B32] tabular-nums">
                642
              </span>
              <span className="font-mono text-xs font-medium text-[#1D6B48] tabular-nums">
                +14 pts vs prior
              </span>
            </div>
            <p className="text-xs font-medium text-[#9A5B13]">Needs attention</p>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-right">
            <div>
              <p className="text-[#929A95]">Utilization</p>
              <p className="font-mono text-sm font-semibold text-[#9A5B13] tabular-nums">61.33%</p>
            </div>
            <div>
              <p className="text-[#929A95]">Active overdue</p>
              <p className="font-mono text-sm font-semibold text-[#1D6B48] tabular-nums">₹0</p>
            </div>
          </div>
        </div>

        {/* Linear 300-900 scale */}
        <div className="space-y-1">
          <div className="relative h-1.5 w-full rounded-full bg-[#F0F3F0]">
            <div className="absolute inset-y-0 left-0 rounded-l-full bg-[#E8C7C7]/75" style={{ width: '41.6%' }} />
            <div className="absolute inset-y-0 bg-[#EDD8B4]/80" style={{ left: '41.6%', width: '25%' }} />
            <div className="absolute inset-y-0 right-0 rounded-r-full bg-[#CCE0D6]/90" style={{ left: '66.6%' }} />
            <div
              className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-[#153B32]"
              style={{ left: `${((642 - 300) / 600) * 100}%` }}
            />
          </div>
          <div className="flex justify-between font-mono text-[10px] text-[#929A95] tabular-nums">
            <span>300</span>
            <span>550</span>
            <span>700</span>
            <span>900</span>
          </div>
        </div>

        {/* Dominant Next Step Preview */}
        <div className="rounded-lg border border-[#CFD5D1] bg-[#F0F3F0] p-4 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#153B32]">Recommended next step</span>
            <span className="font-medium text-[#9E2A2B]">High priority</span>
          </div>
          <p className="text-sm font-semibold text-[#202925]">
            Lower balance on Example Bank (82%)
          </p>
          <p className="text-xs leading-relaxed text-[#707B75]">
            Reported at <span className="font-mono text-[#202925] tabular-nums">₹82,000 / ₹1,00,000</span>{' '}
            (<span className="font-mono text-[#9E2A2B] tabular-nums">82%</span>). Informational
            30% benchmark target is <span className="font-mono text-[#202925] tabular-nums">₹30,000</span>.
          </p>
        </div>

        {/* Compact Account Rows */}
        <div className="divide-y divide-[#E3E7E4] text-xs">
          <div className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-medium text-[#202925]">Demo Consumer Finserv</p>
              <p className="text-[11px] text-[#9A5B13]">Closure date present while status is Active</p>
            </div>
            <span className="font-mono font-medium text-[#202925] tabular-nums">₹0 bal</span>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <div>
              <p className="font-medium text-[#202925]">Sample Bank</p>
              <p className="text-[11px] text-[#707B75]">Credit Card · ₹10,000 / ₹50,000 · Paid on time</p>
            </div>
            <span className="font-mono font-medium text-[#1D6B48] tabular-nums">STD</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onExplore}
          className="flex w-full items-center justify-between border-t border-[#E3E7E4] pt-3 text-xs font-medium text-[#153B32] hover:underline"
        >
          <span>Open full interactive demo workspace</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function LandingPage({
  onNavigate,
  onSignIn,
  isAuthenticated,
}: {
  onNavigate: (r: AppRoute) => void;
  onSignIn: () => void;
  isAuthenticated: boolean;
}) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div>
      {/* Hero */}
      <section className="mx-auto max-w-[1160px] px-4 py-14 sm:px-8 lg:py-20">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
              Sure Financial · Credit health for India
            </p>
            <h1 className="font-display text-[clamp(2rem,3.8vw,3.15rem)] font-semibold leading-[1.09] tracking-tight text-[#202925]">
              Your credit score is a starting point. Not the whole story.
            </h1>
            <p className="max-w-[52ch] text-base leading-relaxed text-[#707B75]">
              Understand your credit report, discover what needs attention, and get a practical plan
              to improve your credit health.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('/credit-health-check')}
                className="btn-primary px-5 py-2.5 text-sm"
              >
                Check your credit health
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  document.getElementById('how-it-works')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="btn-secondary px-5 py-2.5 text-sm"
              >
                See how it works
              </button>
            </div>
            <p className="pt-1 text-xs text-[#929A95]">
              No PAN or Aadhaar required · Deterministic analysis rules · Labelled fictional demo mode
            </p>
          </div>

          <div className="lg:col-span-6">
            <ProductInterfacePreview
              onExplore={isAuthenticated ? () => onNavigate('/dashboard') : onSignIn}
            />
          </div>
        </div>

        {/* Restraint Principles Strip */}
        <div className="mt-16 grid grid-cols-1 gap-8 border-t border-[#E3E7E4] pt-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <p className="text-xs font-semibold text-[#153B32]">Deterministic engine</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#707B75]">
              Utilization, overdue amounts, enquiries, and anomalies are computed by explicit rules —
              never guessed by AI.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#153B32]">Evidence first</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#707B75]">
              Every finding cites the underlying account fields, lender name, and report confidence
              score.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#153B32]">No score promises</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#707B75]">
              We explain what might help and what limits apply without guaranteeing specific point
              gains.
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold text-[#153B32]">Privacy by design</p>
            <p className="mt-1.5 text-xs leading-relaxed text-[#707B75]">
              Uploaded PDFs stay in private storage with explicit consent controls and permanent
              deletion.
            </p>
          </div>
        </div>
      </section>

      {/* Problem & How it works */}
      <section id="how-it-works" className="border-y border-[#E3E7E4] bg-white py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
              How it works
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#202925]">
              From a dense bureau report to a clear, manageable plan.
            </h2>
            <p className="mt-3 text-sm sm:text-base leading-relaxed text-[#707B75]">
              Borrowers are often handed a three-digit score without knowing which cards, past late
              months, enquiries, or possible reporting mistakes deserve attention first.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3 border-t border-[#E3E7E4] pt-10">
            <div className="space-y-2.5">
              <span className="font-mono text-xs font-semibold text-[#153B32] tabular-nums">
                01
              </span>
              <h3 className="font-display text-base font-semibold text-[#202925]">
                Add a report or explore demo mode
              </h3>
              <p className="text-sm leading-relaxed text-[#707B75]">
                Upload a CIBIL, Experian, CRIF, or Equifax PDF for inline extraction review, enter
                accounts manually, or load the fictional Rahul Sharma walkthrough.
              </p>
            </div>

            <div className="space-y-2.5">
              <span className="font-mono text-xs font-semibold text-[#153B32] tabular-nums">
                02
              </span>
              <h3 className="font-display text-base font-semibold text-[#202925]">
                Review findings &amp; plain-language context
              </h3>
              <p className="text-sm leading-relaxed text-[#707B75]">
                Rules verify card utilization, active overdue balances, historical late payments,
                90-day enquiries, and closure anomalies — keeping unknown fields clearly marked.
              </p>
            </div>

            <div className="space-y-2.5">
              <span className="font-mono text-xs font-semibold text-[#153B32] tabular-nums">
                03
              </span>
              <h3 className="font-display text-base font-semibold text-[#202925]">
                Work your action plan &amp; track snapshots
              </h3>
              <p className="text-sm leading-relaxed text-[#707B75]">
                Tackle account-specific tasks, prepare evidence for official CIBIL disputes, set
                payment reminders, and compare future confirmed reports side by side.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Example Findings — Editorial Hairline List */}
      <section className="mx-auto max-w-[1160px] px-4 py-20 sm:px-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
              Example findings · Fictional demo profile
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#202925]">
              Every insight separates evidence, priority, and next steps.
            </h2>
          </div>
          <button
            type="button"
            onClick={isAuthenticated ? () => onNavigate('/dashboard') : onSignIn}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#153B32] hover:underline whitespace-nowrap self-start sm:self-auto"
          >
            Explore Rahul Sharma demo
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="mt-8 surface-panel divide-y divide-[#E3E7E4] px-6">
          <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-3">
              <p className="text-xs font-medium text-[#9A5B13]">High priority · Utilization</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#202925] tabular-nums">
                61.33%
              </p>
            </div>
            <div className="sm:col-span-9 space-y-1">
              <h3 className="font-display text-[15px] font-semibold text-[#202925]">
                Elevated revolving credit utilization across active cards
              </h3>
              <p className="text-sm text-[#707B75]">
                ₹92,000 reported against ₹1,50,000 combined credit card limit. Installment loans
                are excluded. Action plan splits this into per-card payoff targets.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-3">
              <p className="text-xs font-medium text-[#9A5B13]">Medium priority · Verification</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#202925] tabular-nums">
                ₹0 bal
              </p>
            </div>
            <div className="sm:col-span-9 space-y-1">
              <h3 className="font-display text-[15px] font-semibold text-[#202925]">
                Verify closure status on consumer loan
              </h3>
              <p className="text-sm text-[#707B75]">
                Account lists a closure date while status remains Active. Verify your lender NOC or
                closure letter before drafting a dispute.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 py-5 sm:grid-cols-12 sm:items-center">
            <div className="sm:col-span-3">
              <p className="text-xs font-medium text-[#1D6B48]">Historical · Payment history</p>
              <p className="mt-1 font-mono text-xl font-semibold text-[#202925] tabular-nums">
                30 DPD
              </p>
            </div>
            <div className="sm:col-span-9 space-y-1">
              <h3 className="font-display text-[15px] font-semibold text-[#202925]">
                One past late payment, ₹0 currently overdue
              </h3>
              <p className="text-sm text-[#707B75]">
                Clearly distinguished from active delinquency so you focus on uninterrupted on-time
                repayments rather than unnecessary disputes.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Personalized Action Plan Explanation */}
      <section className="border-t border-[#E3E7E4] bg-[#F0F3F0]/60 py-16">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-8 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
              Practical action plans
            </p>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
              Account-specific steps grounded in your actual balances.
            </h2>
            <p className="text-sm leading-relaxed text-[#707B75]">
              Instead of generic tips like “improve your utilization,” Sure Score Coach shows the
              reported balance, limit, utilization percentage, and informational 30% benchmark for
              each card — without pushing loans or risky products.
            </p>
          </div>
          <div className="lg:col-span-7 surface-panel p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#9E2A2B]">High priority · Utilization</span>
              <span className="text-[#707B75]">Example card breakdown (fictional)</span>
            </div>
            <p className="font-display text-base font-semibold text-[#202925]">
              Lower balance on Example Bank (82%)
            </p>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 rounded-lg border border-[#E3E7E4] bg-[#F8F9F7] p-4 text-xs">
              <div>
                <p className="text-[#929A95]">Outstanding</p>
                <p className="mt-0.5 font-mono font-semibold text-[#202925] tabular-nums">₹82,000</p>
              </div>
              <div>
                <p className="text-[#929A95]">Credit limit</p>
                <p className="mt-0.5 font-mono font-medium text-[#202925] tabular-nums">₹1,00,000</p>
              </div>
              <div>
                <p className="text-[#929A95]">Utilization</p>
                <p className="mt-0.5 font-mono font-semibold text-[#9E2A2B] tabular-nums">82%</p>
              </div>
              <div>
                <p className="text-[#929A95]">To ~30% benchmark</p>
                <p className="mt-0.5 font-mono font-semibold text-[#153B32] tabular-nums">₹52,000</p>
              </div>
            </div>
            <p className="text-[11px] text-[#707B75]">
              Informational target (30% = ₹30,000) — not a mandatory payment or guaranteed score-improvement amount.
            </p>
          </div>
        </div>
      </section>

      {/* Trust & Privacy */}
      <section className="border-y border-[#E3E7E4] bg-white py-20">
        <div className="mx-auto max-w-[1160px] px-4 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
              Privacy &amp; trust
            </p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#202925]">
              Built for financial accuracy and borrower control, not loan selling.
            </h2>
          </div>
          <div className="mt-10 grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-2">
              <Lock className="h-4 w-4 text-[#153B32]" />
              <h3 className="text-sm font-semibold text-[#202925]">Private document handling</h3>
              <p className="text-xs leading-relaxed text-[#707B75]">
                Uploaded PDFs are validated, hashed, and stored privately — never exposed via public
                URLs.
              </p>
            </div>
            <div className="space-y-2">
              <Scale className="h-4 w-4 text-[#153B32]" />
              <h3 className="text-sm font-semibold text-[#202925]">Affordability guardrails</h3>
              <p className="text-xs leading-relaxed text-[#707B75]">
                Guidance never recommends costly loans or unauthorized credit-repair services.
              </p>
            </div>
            <div className="space-y-2">
              <FileText className="h-4 w-4 text-[#153B32]" />
              <h3 className="text-sm font-semibold text-[#202925]">Honest dispute guidance</h3>
              <p className="text-xs leading-relaxed text-[#707B75]">
                Direct links to the official CIBIL dispute portal without claiming unintegrated
                auto-filing.
              </p>
            </div>
            <div className="space-y-2">
              <TrendingUp className="h-4 w-4 text-[#153B32]" />
              <h3 className="text-sm font-semibold text-[#202925]">Consent &amp; deletion</h3>
              <p className="text-xs leading-relaxed text-[#707B75]">
                Grant or revoke processing, AI-explanation, and optional analytics
                consents anytime, or delete all stored data in Settings.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ & Final CTA */}
      <section className="mx-auto max-w-[820px] px-4 py-20 sm:px-8">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
          Frequently asked questions
        </h2>
        <div className="mt-6 divide-y divide-[#E3E7E4] border-y border-[#E3E7E4]">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="py-5">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-4 text-left"
                >
                  <span className="font-display text-[15px] font-medium text-[#202925]">
                    {item.q}
                  </span>
                  {isOpen ? (
                    <ChevronUp className="h-4 w-4 shrink-0 text-[#707B75]" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-[#707B75]" />
                  )}
                </button>
                {isOpen && (
                  <p className="mt-3 text-sm leading-relaxed text-[#707B75]">{item.a}</p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-14 rounded-[12px] bg-[#153B32] p-8 sm:p-10 text-white">
          <h3 className="font-display text-2xl font-semibold tracking-tight">
            Ready to understand what your credit report is saying?
          </h3>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#CCE0D6]">
            Complete the 60-second preliminary health check without signing in, or open the
            interactive Rahul Sharma demo workspace.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/credit-health-check')}
              className="rounded-lg bg-white px-5 py-2.5 text-sm font-medium text-[#153B32] hover:bg-[#F0F3F0] transition-colors whitespace-nowrap"
            >
              Check your credit health
            </button>
            <button
              type="button"
              onClick={isAuthenticated ? () => onNavigate('/dashboard') : onSignIn}
              className="rounded-lg border border-white/30 px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors whitespace-nowrap"
            >
              {isAuthenticated ? 'Open dashboard' : 'Sign in & explore demo'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

interface CheckResult {
  preliminary: boolean;
  disclaimer: string;
  summary: string;
  priorities: Array<{ title: string; detail: string; priority: 'high' | 'medium' | 'low' }>;
  suggestedNextStep: string;
}

export function CreditHealthCheckPage({
  onSignIn,
  onNavigate,
  isAuthenticated,
}: {
  onSignIn: () => void;
  onNavigate: (r: AppRoute) => void;
  isAuthenticated: boolean;
}) {
  const [approximateScore, setApproximateScore] = useState('600_679');
  const [activeCards, setActiveCards] = useState('2_3');
  const [mainConcern, setMainConcern] = useState('high_utilization');
  const [hasMissedPayments, setHasMissedPayments] = useState('yes_past');
  const [knowsUtilization, setKnowsUtilization] = useState('over_50');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CheckResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/credit-health-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: 'web-check',
          approximateScore,
          activeCards,
          mainConcern,
          hasMissedPayments,
          knowsUtilization,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate assessment');
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[740px] px-4 py-14 sm:px-8">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
        Preliminary assessment · No sign-in needed
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-[#202925]">
        Credit Health Check
      </h1>
      <p className="mt-2 text-sm sm:text-base leading-relaxed text-[#707B75]">
        Answer five quick questions for an immediate educational checklist. We never ask for PAN,
        Aadhaar, or bank logins.
      </p>

      {!result ? (
        <form onSubmit={handleSubmit} className="mt-8 space-y-5 surface-panel p-6 sm:p-8">
          <div>
            <label htmlFor="chk-score" className="block text-sm font-medium text-[#202925]">
              1. Approximate credit score range
            </label>
            <select
              id="chk-score"
              value={approximateScore}
              onChange={(e) => setApproximateScore(e.target.value)}
              className="control-input mt-2 !py-2.5"
            >
              <option value="below_600">Below 600</option>
              <option value="600_679">600 – 679</option>
              <option value="680_749">680 – 749</option>
              <option value="750_plus">750 or above</option>
              <option value="unsure">I am not sure</option>
            </select>
          </div>

          <div>
            <label htmlFor="chk-cards" className="block text-sm font-medium text-[#202925]">
              2. Active credit cards
            </label>
            <select
              id="chk-cards"
              value={activeCards}
              onChange={(e) => setActiveCards(e.target.value)}
              className="control-input mt-2 !py-2.5"
            >
              <option value="0">None</option>
              <option value="1">1 card</option>
              <option value="2_3">2–3 cards</option>
              <option value="4_plus">4 or more cards</option>
            </select>
          </div>

          <div>
            <label htmlFor="chk-concern" className="block text-sm font-medium text-[#202925]">
              3. Main credit concern right now
            </label>
            <select
              id="chk-concern"
              value={mainConcern}
              onChange={(e) => setMainConcern(e.target.value)}
              className="control-input mt-2 !py-2.5"
            >
              <option value="high_utilization">High credit card balance / utilization</option>
              <option value="missed_payments">Missed or delayed payments</option>
              <option value="possible_error">Possible error or closed account still open</option>
              <option value="many_enquiries">Multiple recent loan or card enquiries</option>
              <option value="general_improvement">General understanding and monitoring</option>
            </select>
          </div>

          <div>
            <label htmlFor="chk-missed" className="block text-sm font-medium text-[#202925]">
              4. Have you missed a payment?
            </label>
            <select
              id="chk-missed"
              value={hasMissedPayments}
              onChange={(e) => setHasMissedPayments(e.target.value)}
              className="control-input mt-2 !py-2.5"
            >
              <option value="yes_recent">Yes, currently overdue or very recent</option>
              <option value="yes_past">Yes, in the past (cleared now)</option>
              <option value="no">No missed payments</option>
              <option value="unsure">Not sure</option>
            </select>
          </div>

          <div>
            <label htmlFor="chk-util" className="block text-sm font-medium text-[#202925]">
              5. Roughly how much of your combined card limit do you use?
            </label>
            <select
              id="chk-util"
              value={knowsUtilization}
              onChange={(e) => setKnowsUtilization(e.target.value)}
              className="control-input mt-2 !py-2.5"
            >
              <option value="under_30">Under 30%</option>
              <option value="30_to_50">30% – 50%</option>
              <option value="over_50">Over 50%</option>
              <option value="unsure">Not sure</option>
            </select>
          </div>

          {error && <p className="text-sm text-[#9E2A2B]">{error}</p>}

          <button type="submit" disabled={submitting} className="btn-primary px-5 py-2.5">
            {submitting ? 'Generating checklist...' : 'View preliminary assessment'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <div className="mt-8 space-y-6 surface-panel p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#1D6B48]" />
            <div>
              <h2 className="font-display text-lg font-semibold text-[#202925]">
                Preliminary guidance
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#707B75]">{result.summary}</p>
            </div>
          </div>

          <div className="divide-y divide-[#E3E7E4] border-y border-[#E3E7E4]">
            {result.priorities.map((p) => (
              <div key={p.title} className="py-4">
                <p
                  className={`text-xs font-medium ${p.priority === 'high'
                    ? 'text-[#9E2A2B]'
                    : p.priority === 'medium'
                      ? 'text-[#9A5B13]'
                      : 'text-[#1D6B48]'
                    }`}
                >
                  {p.priority.charAt(0).toUpperCase()}
                  {p.priority.slice(1)} priority
                </p>
                <h3 className="mt-1 font-display text-[15px] font-semibold text-[#202925]">
                  {p.title}
                </h3>
                <p className="mt-1 text-sm text-[#707B75]">{p.detail}</p>
              </div>
            ))}
          </div>

          <p className="rounded-lg bg-[#F0F3F0] p-4 text-xs leading-relaxed text-[#707B75]">
            {result.disclaimer}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={isAuthenticated ? () => onNavigate('/dashboard') : onSignIn}
              className="btn-primary px-5 py-2.5"
            >
              {isAuthenticated ? 'Open full workspace' : 'Sign in to analyze a report'}
            </button>
            <button
              type="button"
              onClick={() => setResult(null)}
              className="btn-secondary px-4 py-2.5"
            >
              Retake check
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function StaticInfoPage({ type }: { type: 'about' | 'privacy' | 'terms' }) {
  if (type === 'about') {
    return (
      <div className="mx-auto max-w-[740px] px-4 py-14 sm:px-8 space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">About</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#202925]">
          Built to make Indian credit reports understandable and actionable.
        </h1>
        <p className="text-sm sm:text-base leading-relaxed text-[#707B75]">
          Sure Score Coach helps borrowers interpret their credit reports using deterministic rules,
          clear evidence, affordability-aware recommendations, structured dispute preparation, and
          honest report-to-report progress tracking.
        </p>
        <p className="text-sm sm:text-base leading-relaxed text-[#707B75]">
          Financial calculations stay separate from language generation: deterministic rules compute
          utilization, identify overdue balances, distinguish historical delays from active dues,
          and detect anomalies. Plain-language explanations only simplify already-validated findings,
          with deterministic fallbacks whenever AI is unavailable.
        </p>
      </div>
    );
  }

  if (type === 'privacy') {
    return (
      <div className="mx-auto max-w-[740px] px-4 py-14 sm:px-8 space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
          Privacy &amp; data protection
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#202925]">
          Your credit data stays minimal, private, and under your control.
        </h1>
        <div className="space-y-4 text-sm leading-relaxed text-[#707B75]">
          <p>
            <strong className="font-semibold text-[#202925]">Minimal collection:</strong> We do not
            collect Aadhaar, PAN, bank passwords, or OTPs. Onboarding gathers only your first name,
            optional age/employment category, and credit health goals.
          </p>
          <p>
            <strong className="font-semibold text-[#202925]">Private storage:</strong> Uploaded
            credit report PDFs and dispute attachments are validated, stored outside public web
            directories, and never exposed via public URLs. Ownership checks run on every request.
          </p>
          <p>
            <strong className="font-semibold text-[#202925]">Consent &amp; withdrawal:</strong> You
            can grant or revoke data-processing, AI-explanation, and analytics consents in Settings
            at any time. Analytics is optional and is not required to use the application.
          </p>
          <p>
            <strong className="font-semibold text-[#202925]">Product analytics:</strong> If you
            explicitly enable analytics, we use PostHog to understand application usage,
            feature adoption, and navigation patterns. Events may include page names and
            product interaction events. We do not intentionally send credit scores, financial
            details, report contents, or uploaded documents in analytics events. Automatic
            event capture and session recording are disabled. You can withdraw analytics
            consent in Settings at any time.
          </p>
          <p>
            <strong className="font-semibold text-[#202925]">Retention &amp; deletion:</strong> You
            may permanently delete your reports, uploaded files, disputes, reminders, and profile
            directly from Settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[740px] px-4 py-14 sm:px-8 space-y-6">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#397B62]">
        Terms of use
      </p>
      <h1 className="font-display text-3xl font-semibold tracking-tight text-[#202925]">
        Educational guidance, not financial advice.
      </h1>
      <div className="space-y-4 text-sm leading-relaxed text-[#707B75]">
        <p>
          Sure Score Coach provides educational credit health analysis and workflow organization
          based strictly on the information supplied by you or clearly labelled demo records.
        </p>
        <p>
          Informational utilization bands and anomaly alerts are product guidance — not official
          bureau scoring formulas or confirmed errors. Always verify balances and statuses directly
          with your lender before making payments or submitting formal disputes.
        </p>
        <p>
          We do not guarantee specific credit score improvements, loan approvals, or dispute
          outcomes, and we do not submit disputes directly to credit bureaus without an authorized
          integration.
        </p>
      </div>
    </div>
  );
}
