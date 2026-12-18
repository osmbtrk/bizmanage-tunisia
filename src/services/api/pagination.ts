/** Read every page with a stable order; never turn a failed page into an empty result. */
export async function collectPages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null }>, pageSize = 500): Promise<{ data: T[]; error: null }> {
  const rows: T[] = [];
  let expected: number | undefined;
  for (let from = 0; ; ) {
    const result = await read(from, from + pageSize - 1);
    if (result.error) throw new Error(result.error.message);
    if (result.count != null) {
      if (expected !== undefined && expected !== result.count) throw new Error('Les données ont changé pendant la lecture. Réessayez.');
      expected = result.count;
    }
    rows.push(...(result.data ?? []));
    const received = result.data?.length ?? 0;
    if (received === 0 || (expected !== undefined && rows.length >= expected)) break;
    from += received;
  }
  if (expected !== undefined && rows.length !== expected) throw new Error('Lecture incomplète. Réessayez.');
  return { data: rows, error: null };
}
