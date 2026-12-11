import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateExplainRegistry } from './explainValidator';
import { EXPLANATIONS, GUIDED_TOUR_IDS } from './explanations';

describe('Explain Mode registry integrity', () => {
  it('matches every data-explain DOM attribute with an entry and valid <=20 line source slice', () => {
    const rootDir = path.resolve(process.cwd());
    const result = validateExplainRegistry(rootDir);
    expect(result.errors).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.foundDomIds.length).toBeGreaterThanOrEqual(18);
  });

  it('defines all 8 guided tour steps inside EXPLANATIONS', () => {
    expect(GUIDED_TOUR_IDS).toHaveLength(8);
    for (const id of GUIDED_TOUR_IDS) {
      expect(EXPLANATIONS[id]).toBeDefined();
      expect(EXPLANATIONS[id].why.length).toBeGreaterThan(20);
      expect(EXPLANATIONS[id].how.length).toBeGreaterThanOrEqual(2);
    }
  });
});
