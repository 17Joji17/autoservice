import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, id, 'aria-describedby': describedBy, className = '', required, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const mandatory =
    required ?? (Boolean(props.name) && props.type !== 'file' && props.name !== 'description');

  const description = [describedBy, hint && inputId + '-hint', error && inputId + '-error']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ui-field">
      <label htmlFor={inputId} className="ui-label">
        {label}
        {mandatory && <span aria-hidden="true"> *</span>}
      </label>

      <input
        id={inputId}
        ref={ref}
        required={mandatory}
        aria-required={mandatory || undefined}
        className={`ui-input ${className}`}
        aria-invalid={Boolean(error)}
        aria-describedby={description || undefined}
        {...props}
      />

      {hint && (
        <span id={inputId + '-hint'} className="ui-hint">
          {hint}
        </span>
      )}
      {error && (
        <span id={inputId + '-error'} className="ui-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
});

export default Input;
