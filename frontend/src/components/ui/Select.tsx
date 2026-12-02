import { useId } from 'react';
import type { ComponentPropsWithRef } from 'react';

type SelectProps = ComponentPropsWithRef<'select'> & { label: string; error?: string };

export default function Select({ label, error, id, children, ...props }: SelectProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <div className="ui-field">
      <label className="ui-label" htmlFor={fieldId}>
        {label}
      </label>
      <select
        {...props}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${fieldId}-error` : undefined}
      >
        {children}
      </select>
      {error && (
        <span className="ui-error" id={`${fieldId}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
