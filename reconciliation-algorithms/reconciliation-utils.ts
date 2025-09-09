/**
 * Payment reconciliation utilities
 *
 * Handles matching bank payments to invoices when parents mess up the references.
 * Uses fuzzy matching and confidence scoring to figure out which payment goes where.
 */

import { MatchingWeights, ReconciliationConfig, MatchingFactors } from './types'

// Generate unique correlation ID for tracking
export const generateCorrelationId = (): string => {
  return `rec_${Date.now()}_${Math.random().toString(36).substring(2, 15)}`
}

// Standardize payment reference for matching
export const standardizeReference = (reference: string): string => {
  if (!reference) return ''

  return reference
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^\w\s-]/g, '')
    .replace(/\s/g, '_')
}

// Calculate overall confidence from weighted factors
export const calculateOverallConfidence = (factors: Record<string, number> | MatchingFactors, weights?: MatchingWeights): number => {
  const defaultWeights: MatchingWeights = {
    bankReference: 0.25,
    amount: 0.3,
    senderAccount: 0.15,
    fuzzyName: 0.2,
    dateProximity: 0.1,
  }

  const finalWeights = weights || defaultWeights
  let weightedSum = 0
  let totalWeight = 0

  for (const [factor, weight] of Object.entries(finalWeights)) {
    if (factor in factors && typeof factors[factor] === 'number') {
      weightedSum += factors[factor] * weight
      totalWeight += weight
    }
  }

  return totalWeight > 0 ? Math.min(Math.max(weightedSum / totalWeight, 0), 1) : 0
}

// Fuzzy name matching - handles typos and abbreviations
export const calculateFuzzyNameMatch = (name1: string, name2: string): number => {
  if (!name1 || !name2) return 0

  const normalized1 = name1
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '')
  const normalized2 = name2
    .toLowerCase()
    .trim()
    .replace(/[^\w\s]/g, '')

  if (normalized1 === normalized2) return 1

  const similarity = calculateStringSimilarity(normalized1, normalized2)

  // Check for word matches (handles different order)
  const words1 = normalized1.split(/\s+/)
  const words2 = normalized2.split(/\s+/)

  let wordMatches = 0
  for (const word1 of words1) {
    for (const word2 of words2) {
      if (word1.length >= 2 && word2.length >= 2) {
        if (word1 === word2 || calculateStringSimilarity(word1, word2) > 0.8) {
          wordMatches++
          break
        }
      }
    }
  }

  const wordMatchScore = wordMatches / Math.max(words1.length, words2.length)
  return Math.max(similarity, wordMatchScore * 0.8)
}

// Learning weights for adaptive matching - recent patterns matter more
export const calculateLearningWeight = (successRate: number, sampleSize: number, recency: number): number => {
  // Base weight from success rate
  let weight = successRate

  const sampleWeight = Math.min(sampleSize / 100, 1)
  weight *= 0.5 + sampleWeight * 0.5

  const recencyWeight = Math.max(0.1, Math.min(1, recency))
  weight *= recencyWeight

  return Math.min(Math.max(weight, 0), 1)
}

// Levenshtein distance for string similarity
export const calculateStringSimilarity = (str1: string, str2: string): number => {
  if (!str1 || !str2) return 0

  const s1 = str1.toLowerCase().trim()
  const s2 = str2.toLowerCase().trim()

  if (s1 === s2) return 1

  const matrix: number[][] = []
  const len1 = s1.length
  const len2 = s2.length

  for (let i = 0; i <= len1; i++) {
    matrix[i] = [i]
  }
  for (let j = 0; j <= len2; j++) {
    matrix[0][j] = j
  }

  for (let i = 1; i <= len1; i++) {
    for (let j = 1; j <= len2; j++) {
      const cost = s1[i - 1] === s2[j - 1] ? 0 : 1
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      )
    }
  }

  const distance = matrix[len1][len2]
  const maxLength = Math.max(len1, len2)

  return maxLength === 0 ? 1 : (maxLength - distance) / maxLength
}

// Date proximity - closer dates score higher
export const calculateDateProximity = (date1: Date | string, date2: Date | string, maxDays = 30): number => {
  const d1 = typeof date1 === 'string' ? new Date(date1) : date1
  const d2 = typeof date2 === 'string' ? new Date(date2) : date2

  const diffTime = Math.abs(d2.getTime() - d1.getTime())
  const days = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

  if (days === 0) return 1
  if (days > maxDays) return 0

  return Math.max(0, (maxDays - days) / maxDays)
}

// Amount matching with tolerance for bank fees
export const calculateAmountMatch = (amount1: number, amount2: number, tolerance = 0.01): number => {
  if (amount1 === amount2) return 1

  const difference = Math.abs(amount1 - amount2)
  const avgAmount = (amount1 + amount2) / 2
  const percentageDiff = difference / avgAmount

  if (percentageDiff <= tolerance) return 1
  if (percentageDiff >= 0.1) return 0

  return Math.max(0, 1 - percentageDiff / 0.1)
}

// Extract tokens from payment reference
export const extractReferenceTokens = (reference: string): string[] => {
  if (!reference) return []

  return reference
    .toUpperCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(token => token.length >= 3)
    .filter(token => !/^\d+$/.test(token))
}

// Calculate reference similarity using tokens
export const calculateReferenceMatch = (ref1: string, ref2: string): number => {
  if (!ref1 || !ref2) return 0

  const tokens1 = extractReferenceTokens(ref1)
  const tokens2 = extractReferenceTokens(ref2)

  if (tokens1.length === 0 || tokens2.length === 0) return 0

  let matches = 0
  for (const token1 of tokens1) {
    for (const token2 of tokens2) {
      if (calculateStringSimilarity(token1, token2) > 0.8) {
        matches++
        break
      }
    }
  }

  return matches / Math.max(tokens1.length, tokens2.length)
}

// Default config settings
export const getDefaultReconciliationConfig = (): ReconciliationConfig => {
  return {
    autoAssignmentThreshold: 0.85,
    matchingWeights: {
      bankReference: 0.25,
      amount: 0.3,
      senderAccount: 0.15,
      fuzzyName: 0.2,
      dateProximity: 0.1,
    },
    fuzzyMatchThreshold: 0.7,
    dateRangeDays: 30,
    enableLearning: true,
    enableAutoAssignment: true,
    maxBatchSize: 100,
    confidenceDecayDays: 90,
    duplicateDetectionWindow: 7,
  }
}

// Retry with exponential backoff
export const retryWithBackoff = async <T>(
  operation: () => Promise<T>,
  maxRetries = 3,
  baseDelay = 1000
): Promise<T> => {
  let lastError: Error | undefined

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation()
    } catch (error) {
      lastError = error as Error

      if (attempt === maxRetries) {
        throw lastError
      }

      const delay = baseDelay * Math.pow(2, attempt) + Math.random() * 1000
      await new Promise(resolve => setTimeout(resolve, delay))
    }
  }

  throw lastError || new Error('Operation failed after all retry attempts')
}

// Performance timing
export const measurePerformance = async <T>(
  operation: () => Promise<T>,
  operationName: string
): Promise<{ result: T; duration: number }> => {
  const startTime = Date.now()

  try {
    const result = await operation()
    const duration = Date.now() - startTime

    console.log(`Performance: ${operationName} completed in ${duration}ms`)

    return { result, duration }
  } catch (error) {
    const duration = Date.now() - startTime
    console.error(`Performance: ${operationName} failed after ${duration}ms`, error)
    throw error
  }
}

// Split array into chunks
export const chunkArray = <T>(array: T[], chunkSize: number): T[][] => {
  const chunks: T[][] = []
  for (let i = 0; i < array.length; i += chunkSize) {
    chunks.push(array.slice(i, i + chunkSize))
  }
  return chunks
}
