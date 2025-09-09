# Period Overlap Detection

Code that prevents double-billing when setting up recurring fees for students.

## The Problem

Schools have different types of recurring fees:
- Monthly tuition
- Quarterly lab fees
- Semester charges
- Academic term fees
- One-off manual stuff

Need to prevent double-billing but still allow backdated corrections when I mess up or students enroll late.

## Examples

Student enrolls in March but needs fees from January:
- Existing: None
- New: Monthly Tuition (January → ongoing)
- Result: ALLOWED - late enrollment, no conflict

I forgot to bill February:
- Existing: Monthly Tuition (March → ongoing)
- New: Monthly Tuition (February → February)
- Result: ALLOWED - backdated single month

Trying to create duplicate billing:
- Existing: Monthly Tuition (January → ongoing)
- New: Monthly Tuition (March → ongoing)
- Result: BLOCKED - would double-bill from March onwards

Adding transport to existing tuition:
- Existing: Monthly Tuition (January → ongoing)
- New: Monthly Transport (January → ongoing)
- Result: ALLOWED - different fee types

## How It Works

Calculate all the billing periods:
```typescript
calculatePeriodRanges({
  startDate: new Date('2024-01-01'),
  endDate: new Date('2024-12-31'),
  frequency: 'MONTHLY'
})
// Returns: 12 periods from Jan-Dec 2024
```

Check if periods overlap:
```typescript
periodsOverlap(period1, period2)
// Returns: true if periods overlap
// Uses: !(period1.end < period2.start || period2.end < period1.start)
```

Main validation function:
```typescript
validateRecurringFeeOverlap(newFee, existingFees)
// Returns: { hasOverlap: boolean, reason?: string, allowBackdating?: boolean }
```

Rules:
- Manual fees never conflict
- Backdated fees allowed for corrections
- Current/future overlaps blocked
- Different fee types can coexist

## Edge Cases

Had to handle:
- Month boundaries (Jan 31 → Feb 28/29)
- Year boundaries
- Leap years
- Mid-month billing starts
- Grace periods for data entry mistakes

## Results

Works for 500+ students with different payment schedules. Haven't had any double-billing incidents since implementing this. Lets staff do necessary backdating while preventing the obvious mistakes.

## Files

- `period-overlap-detection.ts` - The actual logic
- `README.md` - This file
