import { render, screen } from '@testing-library/react';
import CertificationQueuePage from './page';

jest.mock('../../../../stores/auth.store', () => {
  const state = { user: { role: 'admin' } };
  return { useAuthStore: () => state };
});
jest.mock('../../../../lib/api/admin.api', () => ({
  adminApi: {
    listPendingCertifications: jest.fn().mockResolvedValue([
      { id: 'c1', documentType: 'Insurance Certificate', issuedBy: 'Acme', documentId: null },
    ]),
  },
}));
jest.mock('../../../../components/documents/DocumentViewer', () => ({ DocumentViewer: () => null }));

describe('CertificationQueuePage', () => {
  it('lists pending certifications', async () => {
    render(<CertificationQueuePage />);

    expect(await screen.findByText('Insurance Certificate')).toBeTruthy();
  });
});
