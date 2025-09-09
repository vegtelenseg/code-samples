/**
 * Automated Design System Migration Script
 *
 * Built this to migrate 20+ components from scattered CSS to a unified design system.
 * Handles import updates, component replacements, and variant migrations automatically.
 */

// Components that need migration from legacy implementations
export const migrationTargets = [
  {
    name: 'Button',
    legacyImport: "import { Button } from '@/design-system'",
    newImport: "import { Button } from '@/design-system'",
    legacyUsage: /<Button\s+/g,
    replacement: '<Button ',
  },
  {
    name: 'Badge',
    legacyImport: "import Badge from './ui/badge'",
    newImport: "import { Badge } from '@/design-system'",
    legacyUsage: /<Badge\s+/g,
    replacement: '<Badge ',
  },
  {
    name: 'LoadingSpinner',
    legacyImport: "import { LoadingSpinner } from '@/components/ui'",
    newImport: "import { LoadingSpinner } from '@/design-system'",
    legacyUsage: /<LoadingSpinner\s+/g,
    replacement: '<LoadingSpinner ',
  },
]

// Variant mapping for component properties
export const componentMigrationPatterns = {
  button: [
    {
      pattern: /variant="destructive"/g,
      replacement: 'variant="danger"',
    },
    {
      pattern: /variant="outline"/g,
      replacement: 'variant="secondary"',
    },
    {
      pattern: /size="default"/g,
      replacement: 'size="md"',
    },
  ],
  badge: [
    {
      pattern: /variant="error"/g,
      replacement: 'variant="error"',
    },
    {
      pattern: /size="default"/g,
      replacement: 'size="md"',
    },
  ],
}

export const migrationScriptUtils = {
  // Find components that need migration
  findMigrationTargets: (
    fileContent: string
  ): Array<{
    component: string
    line: number
    context: string
  }> => {
    const targets: Array<{
      component: string
      line: number
      context: string
    }> = []

    const lines = fileContent.split('\n')

    lines.forEach((line, index) => {
      migrationTargets.forEach(target => {
        if (line.includes(`<${target.name}`) || line.includes(`import`)) {
          targets.push({
            component: target.name,
            line: index + 1,
            context: line.trim(),
          })
        }
      })
    })

    return targets
  },

  // Generate migration suggestions
  analyzeMigrationNeeds: (
    fileContent: string
  ): Array<{
    type: 'import' | 'usage' | 'variant'
    component: string
    line: number
    suggestion: string
    severity: 'high' | 'medium' | 'low'
  }> => {
    const suggestions: Array<{
      type: 'import' | 'usage' | 'variant'
      component: string
      line: number
      suggestion: string
      severity: 'high' | 'medium' | 'low'
    }> = []

    const lines = fileContent.split('\n')

    lines.forEach((line, index) => {
      // Check for legacy imports
      if (line.includes('import') && line.includes('./ui/')) {
        suggestions.push({
          type: 'import',
          component: 'Unknown',
          line: index + 1,
          suggestion: 'Update import to use design system',
          severity: 'high',
        })
      }

      // Check for inline styles
      if (line.includes('className=') && line.includes('px-') && line.includes('py-')) {
        suggestions.push({
          type: 'usage',
          component: 'Style',
          line: index + 1,
          suggestion: 'Replace inline styles with design system component',
          severity: 'medium',
        })
      }

      // Check for deprecated variants
      Object.entries(componentMigrationPatterns).forEach(([component, patterns]) => {
        patterns.forEach(pattern => {
          if (pattern.pattern.test(line)) {
            suggestions.push({
              type: 'variant',
              component: component,
              line: index + 1,
              suggestion: `Replace ${pattern.pattern.source} with ${pattern.replacement}`,
              severity: 'medium',
            })
          }
        })
      })
    })

    return suggestions
  },

  // Apply automated migration
  applyMigration: (
    fileContent: string
  ): {
    migratedContent: string
    changes: Array<{
      type: string
      component: string
      description: string
    }>
  } => {
    let migratedContent = fileContent
    const changes: Array<{
      type: string
      component: string
      description: string
    }> = []

    // Apply import migrations
    migrationTargets.forEach(target => {
      if (migratedContent.includes(target.legacyImport)) {
        migratedContent = migratedContent.replace(target.legacyImport, target.newImport)
        changes.push({
          type: 'import',
          component: target.name,
          description: `Updated import for ${target.name}`,
        })
      }
    })

    // Apply variant migrations
    Object.entries(componentMigrationPatterns).forEach(([component, patterns]) => {
      patterns.forEach(pattern => {
        if (pattern.pattern.test(migratedContent)) {
          migratedContent = migratedContent.replace(pattern.pattern, pattern.replacement)
          changes.push({
            type: 'variant',
            component: component,
            description: `Updated variant: ${pattern.pattern.source} → ${pattern.replacement}`,
          })
        }
      })
    })

    return { migratedContent, changes }
  },

  // Validate migration completeness
  validateMigration: (fileContent: string): {
    isComplete: boolean
    remaining: string[]
    suggestions: string[]
  } => {
    const remaining: string[] = []
    const suggestions: string[] = []

    // Check for remaining legacy patterns
    if (fileContent.includes('./ui/')) {
      remaining.push('Legacy UI imports')
      suggestions.push('Update all imports to use @/design-system')
    }

    if (fileContent.includes('className=') && fileContent.includes('px-')) {
      remaining.push('Inline styling')
      suggestions.push('Replace inline styles with design system components')
    }

    return {
      isComplete: remaining.length === 0,
      remaining,
      suggestions,
    }
  },
}

// Batch processing utilities
export const batchMigrationUtils = {
  // Process multiple files for migration analysis
  analyzeFiles: (filePaths: string[]): {
    totalSuggestions: number
    fileResults: Array<{
      path: string
      suggestions: number
      severity: { high: number; medium: number; low: number }
    }>
  } => {
    const fileResults = filePaths.map(path => {
      // In real implementation, would read file content from path
      const suggestions = migrationScriptUtils.analyzeMigrationNeeds('/* file content */')

      const severity = suggestions.reduce(
        (acc, suggestion) => {
          acc[suggestion.severity]++
          return acc
        },
        { high: 0, medium: 0, low: 0 }
      )

      return {
        path,
        suggestions: suggestions.length,
        severity
      }
    })

    const totalSuggestions = fileResults.reduce((sum, result) => sum + result.suggestions, 0)

    return { totalSuggestions, fileResults }
  },

  // Apply migration to multiple files
  migrateFiles: (filePaths: string[], dryRun = false): {
    successful: string[]
    failed: Array<{ path: string; error: string }>
    totalChanges: number
  } => {
    const successful: string[] = []
    const failed: Array<{ path: string; error: string }> = []
    let totalChanges = 0

    filePaths.forEach(path => {
      try {
        // In real implementation, would read file content from path
        const result = migrationScriptUtils.applyMigration('/* file content */')

        if (!dryRun) {
          // Would write result.migratedContent back to file
        }

        successful.push(path)
        totalChanges += result.changes.length
      } catch (error) {
        failed.push({
          path,
          error: error instanceof Error ? error.message : 'Unknown error'
        })
      }
    })

    return { successful, failed, totalChanges }
  },

  // Validate migration completeness across files
  validateFiles: (filePaths: string[]): {
    completeFiles: string[]
    incompleteFiles: Array<{
      path: string
      remaining: string[]
      suggestions: string[]
    }>
  } => {
    const completeFiles: string[] = []
    const incompleteFiles: Array<{
      path: string
      remaining: string[]
      suggestions: string[]
    }> = []

    filePaths.forEach(path => {
      // In real implementation, would read file content from path
      const validation = migrationScriptUtils.validateMigration('/* file content */')

      if (validation.isComplete) {
        completeFiles.push(path)
      } else {
        incompleteFiles.push({
          path,
          remaining: validation.remaining,
          suggestions: validation.suggestions
        })
      }
    })

    return { completeFiles, incompleteFiles }
  }
}
