import { describe, expect, it } from 'vitest';
import {
  appendStrokePoint,
  beginStroke,
  clearAllStrokes,
  createInitialStrokeState,
  endStroke,
  redoLastStroke,
  renderExportCanvas,
  undoLastStroke,
} from '../drawing/strokeEngine';

describe('strokeEngine', () => {
  it('stores each stroke with its own brush color and size independently', () => {
    let state = createInitialStrokeState();

    // First stroke in cyan, size 8
    state = beginStroke(state, { x: 0.2, y: 0.2 }, { color: '#22d3ee', size: 8 });
    state = appendStrokePoint(state, { x: 0.2, y: 0.6 });
    state = endStroke(state);

    // Second stroke in coral red, size 18
    state = beginStroke(state, { x: 0.4, y: 0.2 }, { color: '#fb7185', size: 18 });
    state = appendStrokePoint(state, { x: 0.4, y: 0.6 });
    state = endStroke(state);

    expect(state.strokes).toHaveLength(2);
    expect(state.strokes[0].color).toBe('#22d3ee');
    expect(state.strokes[0].size).toBe(8);
    expect(state.strokes[1].color).toBe('#fb7185');
    expect(state.strokes[1].size).toBe(18);
  });

  it('undoes only the last stroke and supports clearAllStrokes', () => {
    let state = createInitialStrokeState();
    state = beginStroke(state, { x: 0.1, y: 0.2 }, { color: '#22d3ee', size: 10 });
    state = appendStrokePoint(state, { x: 0.1, y: 0.5 });
    state = endStroke(state);

    state = beginStroke(state, { x: 0.3, y: 0.2 }, { color: '#facc15', size: 12 });
    state = appendStrokePoint(state, { x: 0.3, y: 0.5 });
    state = endStroke(state);

    state = undoLastStroke(state);
    expect(state.strokes).toHaveLength(1);
    expect(state.strokes[0].color).toBe('#22d3ee');

    state = redoLastStroke(state);
    expect(state.strokes).toHaveLength(2);
    expect(state.strokes[1].color).toBe('#facc15');

    state = clearAllStrokes();
    expect(state.strokes).toHaveLength(0);
    expect(state.redoStack).toHaveLength(0);
    expect(state.activeStrokes.hand1).toBeNull();
    expect(state.activeStrokes.hand2).toBeNull();
  });

  it('supports simultaneous independent strokes for hand1 and hand2', () => {
    let state = createInitialStrokeState();

    state = beginStroke(state, { x: 0.2, y: 0.2 }, { color: '#22d3ee', size: 10 }, 'hand1');
    state = beginStroke(state, { x: 0.8, y: 0.2 }, { color: '#fb7185', size: 12 }, 'hand2');

    state = appendStrokePoint(state, { x: 0.2, y: 0.6 }, 'hand1');
    state = appendStrokePoint(state, { x: 0.8, y: 0.6 }, 'hand2');

    // End hand1 while hand2 keeps drawing.
    state = endStroke(state, 'hand1');
    expect(state.strokes).toHaveLength(1);
    expect(state.activeStrokes.hand1).toBeNull();
    expect(state.activeStrokes.hand2).not.toBeNull();

    state = appendStrokePoint(state, { x: 0.85, y: 0.65 }, 'hand2');
    state = endStroke(state, 'hand2');
    expect(state.strokes).toHaveLength(2);
    expect(state.strokes[0].points).toHaveLength(2);
    expect(state.strokes[1].points).toHaveLength(3);
  });

  it('creates an export canvas sized cleanly from aspect dimensions', () => {
    let state = createInitialStrokeState();
    state = beginStroke(state, { x: 0.2, y: 0.3 }, { color: '#ffffff', size: 10 });
    state = appendStrokePoint(state, { x: 0.8, y: 0.3 });
    state = endStroke(state);

    const canvas = renderExportCanvas(state.strokes, 640, 360);
    expect(canvas.width).toBe(1280);
    expect(canvas.height).toBe(720);
  });
});
