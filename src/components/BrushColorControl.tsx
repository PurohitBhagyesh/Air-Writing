import { useId } from 'react';
import { BRUSH_COLORS } from '../drawing/palette';
import type { BrushSettings } from '../tracking/types';

export interface BrushColorControlProps {
  brush: BrushSettings;
  onBrushChange: (next: BrushSettings) => void;
}

export function BrushColorControl({ brush, onBrushChange }: BrushColorControlProps) {
  const customColorId = useId();

  return (
    <div className="swatch-row">
      {BRUSH_COLORS.map((preset) => {
        const isSelected = brush.color.toLowerCase() === preset.value.toLowerCase();
        return (
          <button
            key={preset.value}
            type="button"
            className={`color-swatch${isSelected ? ' is-selected' : ''}`}
            style={{ '--swatch-color': preset.value } as React.CSSProperties}
            aria-label={`Brush color ${preset.name}`}
            aria-pressed={isSelected}
            onClick={() => onBrushChange({ ...brush, color: preset.value })}
          />
        );
      })}
      <label className="custom-color-picker" htmlFor={customColorId} title="Custom brush color">
        <span className="visually-hidden">Custom brush color</span>
        <input
          id={customColorId}
          type="color"
          value={brush.color}
          onChange={(event) => onBrushChange({ ...brush, color: event.target.value })}
        />
        <span className="custom-color-ring" aria-hidden="true">
          +
        </span>
      </label>
    </div>
  );
}
