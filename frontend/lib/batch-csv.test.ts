import { CSV_TEMPLATE, parseBatchCsv } from './batch-csv';

describe('parseBatchCsv', () => {
  it('reads the template, including quoted commas', () => {
    const [row] = parseBatchCsv(CSV_TEMPLATE);

    expect(row.errors).toEqual([]);
    expect(row.payload.origin).toBe('Lagos, Nigeria');
  });

  it('reports errors per row', () => {
    const [row] = parseBatchCsv(CSV_TEMPLATE.replace(',500,', ',-1,'));

    expect(row.errors).toEqual(['Weight must be positive']);
  });
});
