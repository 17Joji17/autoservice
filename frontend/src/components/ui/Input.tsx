import { forwardRef, useId } from 'react';
import type { InputHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, error, hint, id, 'aria-describedby': describedBy, className = '', ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const description = [describedBy, hint && inputId + '-hint', error && inputId + '-error']
    .filter(Boolean)
    .join(' ');

  return (
    <div className="ui-field">
      <label htmlFor={inputId} className="ui-label">
        {label}
      </label>

      <input
        id={inputId}
        ref={ref}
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
