# SUMVIO simulator product rules

All values model educational scenarios. These are fictional rules and confer no financial entitlement.

| Product | Simulator behavior |
| --- | --- |
| Savings | Cash deposits, withdrawals and interest on each completed UTC day |
| Current | Category labels, filtered transaction totals and CSV/PDF statements, FD only, no daily interest |
| Business | Category reports and statements, FD only and a higher partial-debit minimum |
| Salary | Salary and ordinary credits tracked separately with salary totals |
| Student | STUDENT_BONUS percentage points on term rates and STUDENT_LATE_FEE |
| Zero Balance | No minimum balance |
| Joint | Invitation requires acceptance. Either consenting owner may operate deposits and change instructions |
| Minor | The guardian operates deposits. The minor has read-only access after accepting |
| Senior Citizen | SENIOR_BONUS percentage points on term rates |
| NRE | Simulated overseas credits, incoming transfers from NRE only, FD minimum 12 months, no RD |
| NRO | Domestic credits, FD and RD. No transfers into NRE |

All other eligible products allow FD and RD terms from 1 to 120 months. Partial debits and new bookings preserve the linked account minimum. Account closure requires all deposits to be settled.

## Calculation conventions

- Rates are fictional nominal annual percentages. Select a base from 0 to 20 in increments of 0.01. RATE_FD and RATE_RD supply defaults. Student and senior bonuses are configurable from 0 to 5 percentage points. Terms snapshot their settings at booking.
- Monthly anniversaries preserve the original UTC day and time, clamping to month-end. A January 31 opening returns to March 31 after February. With r = annual percentage / 1200, a cumulative FD of P for n months returns P × (1 + r)^n. Full-month RD contributions use the same factor for their remaining duration. Partial months use proportional simple growth based on actual elapsed time in that calendar period. Calculate per contribution before rounding the aggregate to paise.
- Monthly FD coupons are rounded individually to paise and credited to the linked account. Catch-up combines outstanding coupons. Final settlement includes any unpaid interest. Renewal rolls cumulative proceeds or monthly-payout principal into a new FD at the same terms, starting when processed.
- Early closure reduces the annual rate by EARLY_RATE_PENALTY percentage points, floored at zero. Previous coupons are offset against the recalculated proceeds. The minimum settlement is one paise for tiny rounded coupons. Paid RD fees are not refunded.
- RD installment one is taken at opening. Automatic payments require explicit authorization. Dues retry during the first 24 hours and RD_GRACE_DAYS additional 24-hour periods. After that window, a missed installment requires manual confirmation and the booked late fee. No late fee is taken for an unpaid installment. Maturity pays only funded principal and earned interest. A manual early close stops future debits.
- Positive-rate demand accounts excluding business and current receive closing balance × annual percentage / 36500 daily. Fractional paise carry forward. Calculation begins at migration or account creation. Each minute the worker catches up at most 31 days per eligible account.
- Pre-migration terms have no reliable historical installment calendar. They retain booked simple interest at maturity, principal-only early closure and their original ledger history. No synthetic backfill or new installment schedule is inferred. Existing statement receipts remain in account history.
