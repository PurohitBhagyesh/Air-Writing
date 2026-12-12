import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

describe('Air Writing App', () => {
  const getUserMediaMock = vi.fn();

  beforeEach(() => {
    getUserMediaMock.mockReset();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: getUserMediaMock,
      },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not request camera access on mount and shows the instruction beside preview', () => {
    render(<App />);

    expect(getUserMediaMock).not.toHaveBeenCalled();
    expect(screen.getByText('Pinch to draw. Release to move.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo Last Stroke' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear Canvas' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Copy transparent PNG' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Download PNG' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Snapshot' })).toBeDisabled();
  });

  it('shows a helpful recovery message when camera permission is denied', async () => {
    getUserMediaMock.mockRejectedValueOnce(
      new DOMException('Permission denied', 'NotAllowedError')
    );

    render(<App />);
    const startButtons = screen.getAllByRole('button', { name: /Start Camera/i });
    fireEvent.click(startButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Camera permission was denied');
    });
    expect(screen.getByRole('alert')).toHaveTextContent(/Allow/i);
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });

  it('shows a helpful message when no camera is available', async () => {
    getUserMediaMock.mockRejectedValueOnce(
      new DOMException('Requested device not found', 'NotFoundError')
    );

    render(<App />);
    const startButtons = screen.getAllByRole('button', { name: /Start Camera/i });
    fireEvent.click(startButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('No camera detected');
    });
    expect(screen.getByRole('button', { name: 'Try Again' })).toBeInTheDocument();
  });
});
