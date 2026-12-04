import { useId } from 'react';
import type { ComponentPropsWithRef } from 'react';

type TextareaProps = ComponentPropsWithRef<'textarea'> & { label: string; error?: string };

export default function Textarea({ label, error, id, required, ...props }: TextareaProps) {
  const generated = useId();
  const fieldId = id ?? generated;
  const mandatory = required ?? (Boolean(props.name) && props.name !== 'description');
  return (
    <div className="ui-field">
      <label htmlFor={fieldId} className="ui-label">
        {label}
        {mandatory && <span aria-hidden="true"> *</span>}
      </label>
      <textarea
        {...props}
        id={fieldId}
        required={mandatory}
        aria-required={mandatory || undefined}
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
