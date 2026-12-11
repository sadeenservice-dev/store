import fs from 'node:fs';
import path from 'node:path';
import { EXPLANATIONS } from './explanations.ts';

export interface ExplainValidationResult {
  valid: boolean;
  foundDomIds: string[];
  errors: string[];
}

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

export function validateExplainRegistry(rootDir: string): ExplainValidationResult {
  const srcDir = path.join(rootDir, 'src');
  const files = collectTsxFiles(srcDir);
  const foundDomIds = new Set<string>();
  const errors: string[] = [];

  // Match literal data-explain="id" or conditional data-explain={... ? 'id' : undefined}
  const literalAttrRe = /data-explain="([a-z0-9-]+)"/g;
  const conditionalAttrRe = /data-explain=\{[^}]*['"]([a-z0-9-]+)['"][^}]*\}/g;

  for (const file of files) {
    // Skip explain-mode internal files (e.g. documentation string matches)
    if (file.includes(`${path.sep}explain-mode${path.sep}`)) continue;
    const content = fs.readFileSync(file, 'utf8');

    let match: RegExpExecArray | null;
    while ((match = literalAttrRe.exec(content)) !== null) {
      foundDomIds.add(match[1]);
    }
    while ((match = conditionalAttrRe.exec(content)) !== null) {
      foundDomIds.add(match[1]);
    }
  }

  // 1. Every data-explain attribute in DOM must have an entry in EXPLANATIONS
  for (const domId of foundDomIds) {
    if (!EXPLANATIONS[domId]) {
      errors.push(`DOM attribute data-explain="${domId}" has no matching entry in explanations.ts.`);
    }
  }

  // 2. Every UI entry in EXPLANATIONS must have a matching data-explain attribute in src/
  for (const entry of Object.values(EXPLANATIONS)) {
    if (entry.kind === 'ui' && !foundDomIds.has(entry.id)) {
      errors.push(`UI explanation "${entry.id}" in explanations.ts has no matching data-explain attribute in src/.`);
    }

    // 3. Verify codeFile exists and codeLines range is valid & <= 20 lines
    const targetFile = path.resolve(rootDir, entry.codeFile);
    if (!fs.existsSync(targetFile)) {
      errors.push(`Explanation "${entry.id}" points to missing codeFile "${entry.codeFile}".`);
    } else {
      const lineCount = fs.readFileSync(targetFile, 'utf8').split('\n').length;
      const [start, end] = entry.codeLines;
      if (start < 1 || end < start || end > lineCount || end - start + 1 > 20) {
        errors.push(
          `Explanation "${entry.id}" has invalid codeLines [${start}, ${end}] for ${entry.codeFile} (${lineCount} lines, max snippet 20 lines).`
        );
      }
    }

    // 4. Verify prev & next pointers exist
    if (!EXPLANATIONS[entry.prev]) {
      errors.push(`Explanation "${entry.id}" references missing prev id "${entry.prev}".`);
    }
    if (!EXPLANATIONS[entry.next]) {
      errors.push(`Explanation "${entry.id}" references missing next id "${entry.next}".`);
    }
  }

  return {
    valid: errors.length === 0,
    foundDomIds: Array.from(foundDomIds).sort(),
    errors,
  };
}
