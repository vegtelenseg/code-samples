/**
 * Type definitions for payment reconciliation system
 *
 * These types define the shape of data used in the reconciliation algorithms.
 * Extracted from production code but sanitized for sharing.
 */

export interface MatchingWeights {
  bankReference: number
  amount: number
  senderAccount: number
  fuzzyName: number
  dateProximity: number
}

export interface ReconciliationConfig {
  autoAssignmentThreshold: number
  matchingWeights: MatchingWeights
  fuzzyMatchThreshold: number
  dateRangeDays: number
  enableLearning: boolean
  enableAutoAssignment: boolean
  maxBatchSize: number
  confidenceDecayDays: number
  duplicateDetectionWindow: number
}

export interface IncomingPayment {
  id: string
  amount: number
  paymentDate: Date
  reference?: string
  senderName?: string
  senderAccount?: string
  source: 'BANK_IMPORT' | 'MANUAL_ENTRY' | 'API'
}

export interface MatchingFactors {
  amountMatch: number
  nameMatch: number
  referenceMatch: number
  dateProximity: number
  historicalPatternMatch: number
  senderAccount: number
  bankReferenceMatch: number
  senderAccountMatch: number
}

export interface PaymentMatch {
  invoiceId: string
  customerId: string
  customerName: string
  confidenceScore: number
  matchingFactors: MatchingFactors
  invoiceAmount: number
  amountDifference: number
}

export interface ReconciliationResult {
  paymentId: string
  status: 'MATCHED' | 'REQUIRES_REVIEW' | 'UNMATCHED'
  action: 'AUTO_ASSIGNED' | 'MANUAL_REVIEW' | 'REJECTED'
  confidence: number
  message: string
  matches: PaymentMatch[]
  processingTimeMs?: number
}
