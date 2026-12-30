
import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { authFetch } from '../../lib/firebase.ts';
import { useToast } from '../ui/Toast.tsx';

const CREDIT_GOALS = [
  'Improve my credit score',
  'Understand why my score is low',
  'Fix errors in my credit report',
  'Prepare for a future loan',
  'Monitor my credit health',
];

interface OnboardingFlowProps {
  initialName: string;
  onComplete: (startAction: 'demo' | 'upload' | 'manual') => void;
}

export function OnboardingFlow({ initialName, onComplete }: OnboardingFlowProps) {
  const { notify } = useToast();
  const [step, setStep] = useState(1);
  const [firstName, setFirstName] = useState(initialName || '');
  const [ageRange, setAgeRange] = useState('25-34');
  const [employmentCategory, setEmploymentCategory] = useState('salaried');
  const [goals, setGoals] = useState<string[]>([
    'Improve my credit score',
    'Understand why my score is low',
  ]);
  const [startMethod, setStartMethod] = useState<'demo' | 'upload' | 'manual'>('demo');
  const [consentProcessing, setConsentProcessing] = useState(true);
  const [consentAi, setConsentAi] = useState(true);
  const [consentAnalytics, setConsentAnalytics] = useState(false);
  const [saving, setSaving] = useState(false);

  const toggleGoal = (goal: string) => {
    setGoals((prev) =>
      prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]
    );
  };

  const finish = async () => {
    if (!firstName.trim()) {
      notify('Please enter your first name.', 'error');
      setStep(2);
      return;
    }

    if (!consentProcessing) {
      notify('Consent to process your profile is required to continue.', 'error');
      return;
    }

    setSaving(true);

    try {
      const res = await authFetch('/api/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          firstName: firstName.trim(),
          ageRange,
          employmentCategory,
          creditGoals: goals.length > 0 ? goals : [CREDIT_GOALS[0]],
          consentDataProcessing: consentProcessing,
          consentAiExplanations: consentAi,
          consentAnalytics,
        }),
      });

      if (!res.ok) {
        const d = await res.json();
        throw new Error(d.error || 'Could not complete onboarding');
      }

      if (startMethod === 'demo') {
        await authFetch('/api/demo/activate', { method: 'POST' });
        notify('Sample demo report loaded for exploration.', 'success');
      }

      onComplete(startMethod);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Onboarding failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9F7] px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-xl surface-panel p-6 sm:p-10">
        <div className="flex items-center justify-between text-xs text-[#707B75]">
          <span className="font-display font-semibold text-[#153B32] text-sm">
            Sure Score Coach
          </span>
          <span className="font-mono tabular-nums">Step {step} of 5</span>
        </div>

        <div className="mt-4 flex gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className={`h-1 flex-1 rounded-full transition-colors ${
                i <= step ? 'bg-[#153B32]' : 'bg-[#E3E7E4]'
              }`}
            />
          ))}
        </div>

        <div className="mt-8">
          {step === 1 && (
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
                Welcome to Sure Score Coach
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#707B75]">
                Understand what is shaping your credit health, spot potential discrepancies, follow
                a practical action plan, and compare confirmed reports over time.
              </p>

              <ul className="mt-6 space-y-3 text-sm text-[#202925]">
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#1D6B48] shrink-0" />
                  <span>No PAN, Aadhaar, or bank password ever collected</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#1D6B48] shrink-0" />
                  <span>Deterministic credit math separate from AI explanations</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 text-[#1D6B48] shrink-0" />
                  <span>Explore freely with a fictional Indian demo report</span>
                </li>
              </ul>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
                Basic profile
              </h1>
              <p className="text-sm text-[#707B75]">
                Only minimal details are needed to personalize your workspace.
              </p>

              <div>
                <label htmlFor="ob-name" className="block text-xs font-medium text-[#707B75]">
                  First name
                </label>
                <input
                  id="ob-name"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="e.g. Aarav"
                  className="control-input mt-1.5"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="ob-age" className="block text-xs font-medium text-[#707B75]">
                    Age range (optional)
                  </label>
                  <select
                    id="ob-age"
                    value={ageRange}
                    onChange={(e) => setAgeRange(e.target.value)}
                    className="control-input mt-1.5"
                  >
                    <option value="18-24">18–24</option>
                    <option value="25-34">25–34</option>
                    <option value="35-44">35–44</option>
                    <option value="45-54">45–54</option>
                    <option value="55+">55+</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="ob-emp" className="block text-xs font-medium text-[#707B75]">
                    Employment (optional)
                  </label>
                  <select
                    id="ob-emp"
                    value={employmentCategory}
                    onChange={(e) => setEmploymentCategory(e.target.value)}
                    className="control-input mt-1.5"
                  >
                    <option value="salaried">Salaried</option>
                    <option value="self_employed">Self-employed</option>
                    <option value="freelancer">Freelancer</option>
                    <option value="student">Student</option>
                    <option value="other">Other</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
                Your credit goals
              </h1>
              <p className="mt-1.5 text-sm text-[#707B75]">
                Select any goals you would like to focus on.
              </p>

              <div className="mt-5 space-y-2">
                {CREDIT_GOALS.map((goal) => {
                  const selected = goals.includes(goal);

                  return (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => toggleGoal(goal)}
                      className={`flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left text-sm transition-colors ${
                        selected
                          ? 'border-[#153B32] bg-[#F0F3F0] font-medium text-[#153B32]'
                          : 'border-[#E3E7E4] bg-white text-[#202925] hover:bg-[#F8F9F7]'
                      }`}
                    >
                      <span>{goal}</span>
                      {selected && <Check className="h-4 w-4 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {step === 4 && (
            <div>
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
                How would you like to start?
              </h1>
              <p className="mt-1.5 text-sm text-[#707B75]">
                Uploading a credit report is never required to explore.
              </p>

              <div className="mt-5 space-y-2.5">
                {[
                  {
                    id: 'demo' as const,
                    title: 'Explore a sample demo report',
                    desc: 'Loads fictional borrower Rahul Sharma (CIBIL 642, 61.33% utilization, 2 sample snapshots).',
                  },
                  {
                    id: 'upload' as const,
                    title: 'Upload a credit report PDF',
                    desc: 'Privately extract accounts from CIBIL, Experian, CRIF, or Equifax text PDFs.',
                  },
                  {
                    id: 'manual' as const,
                    title: 'Enter accounts manually',
                    desc: 'Type in card limits, balances, loans, and enquiries with no file upload.',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStartMethod(opt.id)}
                    className={`block w-full rounded-lg border p-4 text-left transition-colors ${
                      startMethod === opt.id
                        ? 'border-[#153B32] bg-[#F0F3F0]'
                        : 'border-[#E3E7E4] bg-white hover:bg-[#F8F9F7]'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#202925]">{opt.title}</p>
                    <p className="mt-1 text-xs text-[#707B75]">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-4">
              <h1 className="font-display text-2xl font-semibold tracking-tight text-[#202925]">
                Privacy &amp; consent
              </h1>

              <p className="text-sm leading-relaxed text-[#707B75]">
                We store only the structured credit details you add or upload, retained until you
                delete them in Settings. Uploaded PDFs remain private and are never accessible via
                public links.
              </p>

              <label className="flex items-start gap-3 rounded-lg border border-[#E3E7E4] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentProcessing}
                  onChange={(e) => setConsentProcessing(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#153B32]"
                />
                <span className="text-sm text-[#202925]">
                  <strong>Required:</strong> Process my credit profile data to compute findings,
                  recommendations, and progress tracking.
                </span>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-[#E3E7E4] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAi}
                  onChange={(e) => setConsentAi(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#153B32]"
                />
                <span className="text-sm text-[#202925]">
                  <strong>Optional:</strong> Allow structured finding summaries (without raw PDFs)
                  to be translated into plain-language explanations.
                </span>
              </label>

              <label className="flex items-start gap-3 rounded-lg border border-[#E3E7E4] p-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consentAnalytics}
                  onChange={(e) => setConsentAnalytics(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-[#153B32]"
                />
                <span className="text-sm text-[#202925]">
                  <strong>Optional:</strong> Allow anonymous product usage analytics to help us
                  understand feature adoption and improve the experience. This does not include
                  your credit score, financial details, or report contents.
                </span>
              </label>

              <p className="text-xs text-[#929A95]">
                You can withdraw consent or permanently delete all data anytime from Settings.
              </p>
            </div>
          )}
        </div>

        <div className="mt-8 flex items-center justify-between border-t border-[#E3E7E4] pt-6">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#707B75] hover:text-[#202925] disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(5, s + 1))}
              className="btn-primary px-5 py-2.5"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving || !consentProcessing}
              onClick={finish}
              className="btn-primary px-5 py-2.5"
            >
              {saving ? 'Setting up workspace...' : 'Enter workspace'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
