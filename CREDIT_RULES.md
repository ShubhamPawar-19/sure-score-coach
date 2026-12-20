# Credit Analysis Rules & Assumptions

Every finding shown in Sure Score Coach is computed deterministically in TypeScript (`src/lib/credit/`). No LLM is ever used to calculate utilization, overdue balances, or scores.

## 1. Revolving Credit Utilization (`rules/utilization.ts`)

- **Formula:** `Total Active Revolving Outstanding Balance / Total Active Revolving Credit Limit × 100`
- **Included accounts:** Active `credit_card` and `overdraft` accounts where both credit limit (`> 0`) and balance (`>= 0`) are known.
- **Excluded accounts:** Installment loans (`personal_loan`, `home_loan`, `auto_loan`, `education_loan`, `consumer_loan`), closed accounts, and accounts with missing/zero limits.
- **Informational guidance bands (NOT official bureau scoring thresholds):**
  - Below `30%`: lower utilization
  - `30% – 49.99%`: moderate utilization
  - `50% – 75%`: elevated utilization
  - Above `75%`: high utilization

## 2. Active Overdue vs Historical Late Payments (`rules/overdue.ts`, `rules/payment-history.ts`)

- Active overdue accounts (`overdueAmount > 0`) are flagged `high` severity separately from historical missed payments.
- Historical delays (`missedPaymentCount > 0` or `maxDpd > 0` with `overdueAmount === 0`) clearly note that making current payments does **not** automatically erase accurate past records.

## 3. Credit Enquiries (`rules/enquiries.ts`)

- Counts `hard` enquiries occurring within **90 days prior to the report date**.
- Triggers a finding when `>= 3` recent hard enquiries exist (`high` severity at `>= 5`).
- Soft enquiries and missing dates are handled safely without assuming every enquiry lowers a score.

## 4. Account Statuses & Potential Errors (`rules/account-status.ts`, `rules/report-errors.ts`)

- Distinguishes `closed` (paid in full) from `settled`, `written_off`, and `suit_filed`.
- Flags *potential* reporting anomalies requiring user verification — never treated as confirmed bureau errors:
  - Duplicate lender/type/open-date combinations
  - Closed accounts showing remaining balances/overdue
  - Active accounts carrying a `closedAt` date
  - Loan balances exceeding sanctioned amounts by `> 15%`

## 5. Data Completeness (`rules/data-completeness.ts`)

- Missing values remain `null` (`Unknown`) — never silently coerced to `0`.
- Low-confidence extractions surface explicit warnings and avoid overconfident recommendations.
