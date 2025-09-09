# Payment Reconciliation Algorithms

**Real production code** from a school management system handling 500+ students and 2000+ invoices.

## The Challenge

Parents pay school fees but often use incorrect or incomplete payment references:

```
Payment received:
- Amount: R1,250.00
- Reference: "PalesaM"
- Sender: "Kgabo Mok"
- Date: 2024-01-15

Which invoice does this match?
- Invoice #12455: Kgabo Mokoena - R1,250.00 - Tuition Fee
- Invoice #12456: Koketso Moloto - R1,250.00 - Tuition Fee
- Invoice #12457: Kuena Moloi - R1,200.00 - Tuition Fee
```

Manual matching is time-consuming and error-prone. We needed intelligent automation.

## My Solution

Multi-factor matching algorithm that combines:

1. **Exact amount matching** (30% weight) - Perfect matches get highest score
2. **Fuzzy name matching** (20% weight) - Handles typos and variations
3. **Reference analysis** (25% weight) - Extracts meaningful tokens
4. **Date proximity** (10% weight) - Recent payments preferred
5. **Historical patterns** (15% weight) - Learn from successful matches

## Key Algorithms

### Fuzzy Name Matching
```typescript
calculateFuzzyNameMatch("Kgabo Mok", "Kgabo Mokoena")
// Returns: 0.82 (82% confidence)

// Handles common variations:
// - Typos: "Palesa" vs "Paleesa"
// - Abbreviations: "P Moloto" vs "Palesa Moloto"
// - Word order: "Moloto Palesa" vs "Palesa Moloto"
```

### Levenshtein Distance
Optimized implementation for measuring edit distance between strings:
```typescript
calculateStringSimilarity("Mokoena", "Mokena")
// Returns: 0.86 (1 character difference out of 7)
```

### Weighted Confidence Scoring
```typescript
calculateOverallConfidence({
  amountMatch: 0.95,    // Nearly exact amount
  nameMatch: 0.82,      // Good name similarity
  referenceMatch: 0.60, // Some reference tokens match
  dateProximity: 0.75   // Payment reasonably close to due date
}, customWeights)
// Returns: 0.83 (83% confidence → Auto-assign)
```

## Configuration

Based on testing, the system uses an 85% confidence threshold for auto-assignment. Payments above this get automatically matched, below this go to manual review.

## Decision Thresholds

From the code configuration:

- **≥85% confidence**: Auto-assign
- **50-84% confidence**: Manual review
- **<50% confidence**: Reject for investigation

## Real-World Impact

Significantly reduced manual payment matching time. The school processes payments with much less manual intervention while maintaining accuracy for financial operations.

## Files

- `reconciliation-utils.ts` - Core algorithms and utilities
- `types.ts` - TypeScript interfaces
- `README.md` - This documentation

## Usage Example

```typescript
import { calculateOverallConfidence, calculateFuzzyNameMatch } from './reconciliation-utils'

// Calculate match confidence for a payment
const confidence = calculateOverallConfidence({
  amountMatch: calculateAmountMatch(payment.amount, invoice.amount),
  nameMatch: calculateFuzzyNameMatch(payment.senderName, invoice.customerName),
  referenceMatch: calculateReferenceMatch(payment.reference, invoice.reference),
  dateProximity: calculateDateProximity(payment.date, invoice.dueDate)
})

if (confidence >= 0.85) {
  // Auto-assign payment to invoice
} else if (confidence >= 0.50) {
  // Send to manual review with suggested matches
} else {
  // Reject and flag for investigation
}
```
