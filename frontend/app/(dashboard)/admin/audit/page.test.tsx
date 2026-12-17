import { render, screen } from '@testing-library/react';
import AuditLogPage from './page';
import { auditApi } from '../../../../lib/api/audit.api';

jest.mock('../../../../stores/auth.store', () => {
  const state = { user: { role: 'carrier' } };
  return { useAuthStore: () => state };
});
jest.mock('../../../../lib/api/audit.api', () => ({ auditApi: { list: jest.fn() } }));

describe('AuditLogPage', () => {
  it('renders nothing and calls no API for non-admins', () => {
    render(<AuditLogPage />);

    expect(screen.queryByText('Audit log')).toBeNull();
    expect(auditApi.list).not.toHaveBeenCalled();
  });
});
