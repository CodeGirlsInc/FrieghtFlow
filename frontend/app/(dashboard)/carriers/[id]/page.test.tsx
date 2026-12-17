import { render, screen } from '@testing-library/react';
import CarrierProfilePage from './page';

jest.mock('next/navigation', () => ({
  useParams: () => ({ id: 'c1' }),
  useRouter: () => ({ back: jest.fn() }),
}));
jest.mock('../../../../lib/api/client', () => ({ apiClient: jest.fn(() => new Promise(() => {})) }));
jest.mock('../../../../lib/api/reviews.api', () => ({
  reviewsApi: { listByCarrier: jest.fn().mockResolvedValue({ total: 0, data: [] }) },
}));
jest.mock('../../../../components/carriers/carrier-reviews', () => ({
  CarrierReviews: ({ carrierId }: { carrierId: string }) => <div>reviews for {carrierId}</div>,
}));

describe('CarrierProfilePage', () => {
  it('renders the shared review list', () => {
    render(<CarrierProfilePage />);

    expect(screen.getByText('reviews for c1')).toBeTruthy();
  });
});
