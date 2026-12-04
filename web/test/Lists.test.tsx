// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Lists } from '../src/components/Lists';
import { fakeClient } from './fake';

const summer = { id: 'l1', ownerId: 'alice', name: 'Summer reads', bookIds: ['b1', 'b2'], createdAt: '' };

describe('Lists', () => {
  it('says when there is no list yet', async () => {
    render(<Lists api={fakeClient()} selected={null} onSelect={vi.fn()} />);
    expect(await screen.findByText('No list yet.')).toBeInTheDocument();
  });

  it('marks the selected list and selects another on click', async () => {
    const onSelect = vi.fn();
    const api = fakeClient({ lists: vi.fn().mockResolvedValue([summer]) });
    render(<Lists api={api} selected="l1" onSelect={onSelect} />);
    const button = await screen.findByRole('button', { name: /Summer reads/ });
    expect(button).toHaveAttribute('aria-current', 'true');
    await userEvent.click(button);
    expect(onSelect).toHaveBeenCalledWith('l1');
  });

  it('creates a list and selects it', async () => {
    const onSelect = vi.fn();
    const created = { ...summer, id: 'l9', name: 'Holidays', bookIds: [] };
    const api = fakeClient({ createList: vi.fn().mockResolvedValue(created) });
    render(<Lists api={api} selected={null} onSelect={onSelect} />);
    await userEvent.type(screen.getByLabelText('New list'), 'Holidays');
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(api.createList).toHaveBeenCalledWith('Holidays');
    expect(await screen.findByRole('button', { name: /Holidays/ })).toBeInTheDocument();
    expect(onSelect).toHaveBeenCalledWith('l9');
  });
});
