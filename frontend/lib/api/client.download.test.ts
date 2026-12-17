import { apiDownload } from './client';

describe('apiDownload', () => {
  it('returns the raw body and the Content-Disposition file name', async () => {
    const blob = new Blob(['a,b']);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'attachment; filename="export.csv"' },
      blob: () => Promise.resolve(blob),
    }) as unknown as typeof fetch;

    await expect(apiDownload('/shipments/export', 'x.csv')).resolves.toEqual({
      blob,
      filename: 'export.csv',
    });
  });
});
