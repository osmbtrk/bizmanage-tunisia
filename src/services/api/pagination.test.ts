import { describe, expect, it } from 'vitest';
import { collectPages } from './pagination';
describe('complete historical reads', () => {
  it('loads all 1122 invoice articles rather than the 1000-row default limit', async () => {
    const rows = Array.from({ length: 1122 }, (_, id) => ({ id }));
    const result = await collectPages(async (from, to) => ({ data: rows.slice(from, to + 1), error: null, count: 1122 }));
    expect(result.data).toHaveLength(1122); expect(result.data.at(-1)?.id).toBe(1121);
  });
  it('continues when the database cap is smaller than the requested page size', async () => {
    const rows = [1,2,3,4,5];
    const result = await collectPages(async from => ({ data: rows.slice(from, from + 2), error: null, count: 5 }), 500);
    expect(result.data).toEqual(rows);
  });
  it('does not report success when a later page fails', async () => {
    await expect(collectPages(async from => from === 0 ? { data: [1, 2], error: null } : { data: null, error: { message: 'Permission denied' } }, 2)).rejects.toThrow('Permission denied');
  });
  it('rejects an incomplete exact-count export', async () => {
    await expect(collectPages(async from => ({ data: from === 0 ? [1] : [], error: null, count: 3 }))).rejects.toThrow('Lecture incomplète');
  });
});
