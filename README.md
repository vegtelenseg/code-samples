# Code Samples

Some code from a school management system I built. Nothing fancy, just stuff that actually works in production.

## What's Here

Four interesting pieces from the platform:

1. Payment matching algorithms
2. Billing logic that doesn't break
3. AWS infrastructure setup
4. Automated migration tooling

---

## Payment Reconciliation

`reconciliation-algorithms/reconciliation-utils.ts`

Parents pay school fees but rarely get the reference numbers right. You get a payment for "PalesaM" worth R1,250 and need to figure out which invoice it's for. Could be any of 20+ similar ones.

Built a matching system that:
- Does fuzzy string matching (handles typos in names)
- Scores confidence based on amount, name similarity, dates, references
- Learns from previous successful matches
- Auto-assigns at 85% confidence threshold

```typescript
// Name matching that handles typos
calculateFuzzyNameMatch("Kgabo Mok", "Kgabo Mokoena") // Maybe 0.85

// Overall confidence from multiple factors
calculateOverallConfidence({
  amountMatch: 0.95,
  nameMatch: 0.82,
  referenceMatch: 0.60,
  dateProximity: 0.75
}, customWeights)
```

---

## Period Overlap Detection

`business-logic/period-overlap-detection.ts`

Had to prevent double-billing when setting up recurring fees, but still allow backdated corrections when I missed payments.

The tricky part is handling different billing frequencies (monthly, termly, annual) and edge cases like leap years and month boundaries. Plus I need to distinguish between actual conflicts and legitimate historical corrections.

Works for 500+ students with all kinds of different payment schedules.

---

## AWS Infrastructure

`infrastructure/aws-components/`

Needed to deploy this thing properly with auto-scaling, monitoring, zero-downtime deployments, the works.

Set up:
- Infrastructure-as-Code with Pulumi (TypeScript, obviously)
- ECS Fargate across multiple availability zones
- RDS PostgreSQL with backups
- CloudFront + S3 for static assets and hosting
- Monitoring and alerts

Currently handles the school's load without issues.

---

## Design System Migration

`design-system-migration/`

Started with 20+ components using scattered CSS and inconsistent patterns. Manual migration would have taken weeks and been error-prone.

Built automated migration tooling that:
- Analyzes files for legacy patterns
- Applies import and component replacements automatically
- Maps old variants to new design system props
- Validates migration completeness

Migrated 20+ components including complex ones (28KB form, main layout, data tables). Cut 60KB from bundle, reduced code complexity by a bit.

---

## Tech Stack

Backend: Node.js, TypeScript, Prisma, PostgreSQL
Frontend: React, TypeScript, Tailwind
Infrastructure: AWS (ECS, RDS, CloudFront), Pulumi
Tools: Docker, GitHub Actions, ESLint, Prettier

---

## Notes

Of course I have sanitized the business details in the modules I have decided to share here, but the technical stuff is authentic.
