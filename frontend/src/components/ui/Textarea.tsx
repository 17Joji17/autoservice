import { useId } from 'react';
import type { ComponentPropsWithRef } from 'react';

type TextareaProps = ComponentPropsWithRef<'textarea'> & { label: string; error?: string };

export default function Textarea({ label, error, id, ...props }: TextareaProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  return (
    <div className="ui-field">
      <label htmlFor={fieldId} className="ui-label">
        {label}
      </label>
      <textarea
        {...props}
        id={fieldId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${fieldId}-error` : undefined}
      />
      {error && (
        <span className="ui-error" id={`${fieldId}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
