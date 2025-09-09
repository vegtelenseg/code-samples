// Period overlap detection for recurring billing

import { addMonths, addYears, isBefore, isAfter, isEqual, format } from 'date-fns'

export type BillingFrequency = 'MONTHLY' | 'QUARTERLY' | 'BI_QUARTERLY' | 'TERM' | 'MANUAL'

export interface PeriodRange {
  start: Date
  end: Date
  frequency: BillingFrequency
}

export interface RecurringFeeData {
  startDate: Date
  endDate: Date | null
  frequency: BillingFrequency
}

export interface OverlapValidationResult {
  hasOverlap: boolean
  reason?: string
  conflictingPeriods?: PeriodRange[]
  allowBackdating?: boolean
}

export function calculatePeriodRanges(feeData: RecurringFeeData): PeriodRange[] {
  const { startDate, endDate, frequency } = feeData
  const periods: PeriodRange[] = []

  if (frequency === 'MANUAL') {
    return []
  }

  let currentStart = new Date(startDate)
  const finalEnd = endDate || addYears(new Date(), 2)

  while (isBefore(currentStart, finalEnd) || isEqual(currentStart, finalEnd)) {
    let periodEnd: Date

    switch (frequency) {
      case 'MONTHLY':
        periodEnd = addMonths(currentStart, 1)
        break
      case 'QUARTERLY':
        periodEnd = addMonths(currentStart, 3)
        break
      case 'BI_QUARTERLY':
        periodEnd = addMonths(currentStart, 6)
        break
      case 'TERM':
        periodEnd = addMonths(currentStart, 4)
        break
      default:
        throw new Error(`Unsupported frequency: ${frequency}`)
    }

    if (endDate && isAfter(periodEnd, endDate)) {
      periodEnd = endDate
    }

    periods.push({
      start: new Date(currentStart),
      end: new Date(periodEnd),
      frequency,
    })

    // Move to next period start
    currentStart = periodEnd

    // Exit condition: if we've reached or passed the end date
    if (endDate && !isBefore(currentStart, endDate)) {
      break
    }
  }

  return periods
}

// Check if two periods overlap
export function periodsOverlap(period1: PeriodRange, period2: PeriodRange): boolean {
  return !(isBefore(period1.end, period2.start) || isBefore(period2.end, period1.start))
}

export function findOverlappingPeriods(fee1: RecurringFeeData, fee2: RecurringFeeData): PeriodRange[] {
  const periods1 = calculatePeriodRanges(fee1)
  const periods2 = calculatePeriodRanges(fee2)
  const overlapping: PeriodRange[] = []

  for (const p1 of periods1) {
    for (const p2 of periods2) {
      if (periodsOverlap(p1, p2)) {
        overlapping.push(p1)
        break
      }
    }
  }

  return overlapping
}

// Validate recurring fee overlap with backdating support
export function validateRecurringFeeOverlap(
  newFee: RecurringFeeData,
  existingFees: RecurringFeeData[]
): OverlapValidationResult {
  // Manual fees never conflict
  if (newFee.frequency === 'MANUAL') {
    return { hasOverlap: false }
  }

  const now = new Date()
  const isBackdated = isBefore(newFee.startDate, now)

  for (const existingFee of existingFees) {
    if (existingFee.frequency === 'MANUAL') {
      continue
    }

    const overlappingPeriods = findOverlappingPeriods(newFee, existingFee)

    if (overlappingPeriods.length > 0) {
      const existingIsBackdated = isBefore(existingFee.startDate, now)

      // Allow backdating for historical corrections
      if (isBackdated && !existingIsBackdated) {
        continue
      }

      // Check gap between backdated fees
      if (isBackdated && existingIsBackdated) {
        const monthsDifference =
          Math.abs(newFee.startDate.getTime() - existingFee.startDate.getTime()) / (1000 * 60 * 60 * 24 * 30)

        const periodGap = getMinimumPeriodGap(newFee.frequency)
        if (monthsDifference >= periodGap * 2) {
          continue
        }
      }

      return {
        hasOverlap: true,
        reason: generateOverlapReason(newFee, existingFee, overlappingPeriods),
        conflictingPeriods: overlappingPeriods,
        allowBackdating: isBackdated && !existingIsBackdated,
      }
    }
  }

  return { hasOverlap: false }
}

function getMinimumPeriodGap(frequency: BillingFrequency): number {
  switch (frequency) {
    case 'MONTHLY':
      return 1
    case 'QUARTERLY':
      return 3
    case 'BI_QUARTERLY':
      return 6
    case 'TERM':
      return 4
    case 'MANUAL':
      return 0
    default:
      return 1
  }
}

function generateOverlapReason(
  newFee: RecurringFeeData,
  existingFee: RecurringFeeData,
  overlappingPeriods: PeriodRange[]
): string {
  const frequencyText = newFee.frequency.toLowerCase().replace('_', '-')
  const periodCount = overlappingPeriods.length
  const firstPeriod = overlappingPeriods[0]
  const lastPeriod = overlappingPeriods[overlappingPeriods.length - 1]

  if (periodCount === 1) {
    return `A ${frequencyText} fee already exists for the period ${format(firstPeriod.start, 'MMM yyyy')}`
  }
  else if (periodCount <= 6) {
    return `A ${frequencyText} fee already exists from ${format(firstPeriod.start, 'MMM yyyy')} to ${format(lastPeriod.start, 'MMM yyyy')} (${periodCount} periods)`
  }
  else {
    const existingHasEndDate = existingFee.endDate !== null
    if (existingHasEndDate) {
      return `A ${frequencyText} fee already exists from ${format(firstPeriod.start, 'MMM yyyy')} to ${format(existingFee.endDate!, 'MMM yyyy')}`
    } else {
      return `An ongoing ${frequencyText} fee already exists starting from ${format(existingFee.startDate, 'MMM yyyy')}`
    }
  }
}

export function isDateWithinRecurringPeriods(date: Date, feeData: RecurringFeeData): boolean {
  const periods = calculatePeriodRanges(feeData)

  return periods.some(
    period =>
      (isAfter(date, period.start) || isEqual(date, period.start)) &&
      (isBefore(date, period.end) || isEqual(date, period.end))
  )
}

export function getNextPeriodStart(feeData: RecurringFeeData): Date | null {
  if (feeData.frequency === 'MANUAL') {
    return null
  }

  const now = new Date()
  const periods = calculatePeriodRanges(feeData)

  const futurePeriod = periods.find(period => isAfter(period.start, now))

  return futurePeriod?.start || null
}

export function calculateTotalBillingAmount(
  feeData: RecurringFeeData,
  amount: number,
  fromDate: Date,
  toDate: Date
): { totalAmount: number; periodCount: number } {
  const periods = calculatePeriodRanges(feeData)

  const applicablePeriods = periods.filter(period =>
    !isAfter(period.start, toDate) && !isBefore(period.end, fromDate)
  )

  return {
    totalAmount: applicablePeriods.length * amount,
    periodCount: applicablePeriods.length
  }
}
