# Design System Migration Tooling

Was focused on getting the backend working well with the frontend, so I just grabbed whatever UI components got the job done. The integration was solid but the UI got hairy quickly because of inconsistent components.

Decided to implement a proper design system, but that meant migrating 20+ existing components. So, this is code I wrote to do this automatically instead of spending quite some time doing it manually.

## The Problem

Inconsistent components all over the place:

```tsx
<div className="px-4 py-2 bg-blue-500 text-white rounded-md">Submit</div>
<button className="bg-primary text-white p-2 rounded shadow">Save</button>
<a className="btn btn-primary px-3 py-2 text-sm">Continue</a>

import Badge from './ui/badge'
import { Badge } from '../components/Badge'
import StatusBadge from './StatusBadge'
```

## What I Built

Migration script that handles:

- Import updates from scattered locations to design system
- Component replacements (old button → new Button)
- Prop mapping (variant="outline" → variant="secondary")
- Validation to make sure I didn't miss anything

## How It Works

Script goes through files and:

1. **Finds stuff to migrate** - scans for old import patterns, inline styles, deprecated props
2. **Applies changes** - updates imports, replaces components, maps old variants to new ones
3. **Validates** - checks that everything got converted properly

Example transformation:
```tsx
// BEFORE
import Badge from './ui/badge'
<Badge variant="destructive" size="default">Error</Badge>

// AFTER
import { Badge } from '@/design-system'
<Badge variant="danger" size="md">Error</Badge>
```

## Results

Migrated 20 components including the big ones:
- RecurringFeeForm
- PaymentAllocationDetails
- Layout

## Code Structure

### Migration Script (`migration-script.ts`)

Core migration engine with:
- `migrationTargets` - Component mapping definitions
- `componentMigrationPatterns` - Variant and prop migrations
- `migrationScriptUtils` - Analysis and transformation functions
- `migrationCommands` - CLI-style commands for different phases

### The Functions

```typescript
// Find components needing migration
findMigrationTargets(fileContent: string): MigrationTarget[]

// Analyze and suggest improvements
analyzeMigrationNeeds(fileContent: string): MigrationSuggestion[]

// Apply automated transformations
applyMigration(fileContent: string): MigrationResult

// Validate migration completeness
validateMigration(fileContent: string): ValidationResult
```

## Usage

The migration tool successfully handled edge cases like:

- Nested components with mixed legacy/new patterns
- Conditional rendering where components appear in ternary expressions
- Prop spreading that needed careful variant mapping
- Import deduplication when multiple legacy imports became one design system import

Example complex migration:
```tsx
// BEFORE - Mixed patterns, complex props
{isLoading ? (
  <div className="flex items-center space-x-2">
    <Spinner variant="spin" size="sm" />
    <span>Loading...</span>
  </div>
) : (
  <Badge variant="error" className={`${baseClasses} ${errorClasses}`}>
    {status}
  </Badge>
)}

// AFTER - Clean design system usage
{isLoading ? (
  <LoadingSpinner size="sm" />
) : (
  <Badge variant="danger" size="md">
    {status}
  </Badge>
)}
```

## Why This Matters

Design system migration isn't just about consistency; more about:

1. One source of truth for all UI components
2. Eliminating duplicate CSS and optimizing rendering
3. Predictable, well-documented component APIs
5. Foundation for future UI development

The automated tooling made this transformation feasible and reliable. Without it, the migration would have been too risky and time-consuming to attempt.

## Files

- `migration-script.ts` - Main migration automation engine
- `README.md` - This documentation

The migration tools are designed to be reusable for future design system updates or similar component transformation projects if I ever run into something similar.
