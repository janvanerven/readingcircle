import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { focusWithinRing } from './Button';

interface Choice<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface ChoiceGroupProps<T extends string> {
  /** Names the group for screen readers and groups the radio buttons */
  legend: string;
  name: string;
  value: T;
  choices: Choice<T>[];
  onChange: (value: T) => void;
}

/**
 * A handful of options of which exactly one applies, laid out as a row of buttons. They are native
 * radio buttons underneath, so arrow keys, form semantics and screen readers work as usual.
 */
export function ChoiceGroup<T extends string>({ legend, name, value, choices, onChange }: ChoiceGroupProps<T>) {
  return (
    <fieldset>
      <legend className="block text-sm font-bold text-ink mb-1.5">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {choices.map(choice => {
          const selected = choice.value === value;
          return (
            <label
              key={choice.value}
              className={cn(
                'inline-flex items-center gap-2 min-h-control px-[11px] rounded-control border text-sm font-bold cursor-pointer transition-colors',
                focusWithinRing,
                selected ? 'border-primary bg-tint text-primary' : 'border-edge bg-surface text-ink hover:bg-tint',
              )}
            >
              <input
                type="radio"
                name={name}
                value={choice.value}
                checked={selected}
                onChange={() => onChange(choice.value)}
                className="sr-only"
              />
              {choice.icon && <choice.icon aria-hidden="true" />}
              {choice.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
