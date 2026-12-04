// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AddBook } from '../src/components/AddBook';
import { fakeClient } from './fake';

describe('AddBook', () => {
  it('asks for a title and an author before calling the API', async () => {
    const api = fakeClient();
    render(<AddBook api={api} onAdded={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add to this list' }));
    expect(screen.getByRole('alert')).toHaveTextContent('A book needs a title and an author.');
    expect(api.addBook).not.toHaveBeenCalled();
  });

  it('adds the book and hands it over', async () => {
    const book = { id: 'b9', title: 'Dune', author: 'Frank Herbert', addedBy: 'alice' };
    const api = fakeClient({ addBook: vi.fn().mockResolvedValue(book) });
    const onAdded = vi.fn();
    render(<AddBook api={api} onAdded={onAdded} />);
    await userEvent.type(screen.getByLabelText('Title'), 'Dune');
    await userEvent.type(screen.getByLabelText('Author'), 'Frank Herbert');
    await userEvent.click(screen.getByRole('button', { name: 'Add to this list' }));
    expect(api.addBook).toHaveBeenCalledWith('Dune', 'Frank Herbert');
    expect(onAdded).toHaveBeenCalledWith(book);
    expect(screen.getByLabelText('Title')).toHaveValue('');
  });
});
