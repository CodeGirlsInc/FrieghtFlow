import { fireEvent, render, screen } from '@testing-library/react';
import { TemplateBar } from './TemplateBar';

jest.mock('../../lib/api/templates.api', () => ({
  templatesApi: { list: jest.fn().mockResolvedValue([{ id: 't1', name: 'Lagos lane' }]) },
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

describe('TemplateBar', () => {
  it('applies the chosen template', async () => {
    const onApply = jest.fn();
    render(<TemplateBar getFields={jest.fn()} onApply={onApply} />);
    await screen.findByText('Lagos lane');
    fireEvent.change(screen.getByLabelText('Start from a template'), { target: { value: 't1' } });

    expect(onApply).toHaveBeenCalledWith({ id: 't1', name: 'Lagos lane' });
  });
});
