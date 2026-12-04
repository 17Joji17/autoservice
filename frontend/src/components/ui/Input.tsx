import { forwardRef, useId, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    error,
    hint,
    id,
    'aria-describedby': describedBy,
    className = '',
    required,
    type,
    ...props
  },
  ref,
) {
  const generatedId = useId();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const inputId = id ?? generatedId;
  const isPassword = type === 'password';
  const mandatory =
    required ?? (Boolean(props.name) && type !== 'file' && props.name !== 'description');

  const description = [describedBy, hint && inputId + '-hint', error && inputId + '-error']
    .filter(Boolean)
    .join(' ');

  const input = (
    <input
      id={inputId}
      ref={ref}
      required={mandatory}
      aria-required={mandatory || undefined}
      className={`ui-input ${className}`}
      aria-invalid={Boolean(error)}
      aria-describedby={description || undefined}
      {...props}
      type={isPassword && passwordVisible ? 'text' : type}
    />
  );

  return (
    <div className="ui-field">
      <label htmlFor={inputId} className="ui-label">
        {label}
        {mandatory && <span aria-hidden="true"> *</span>}
      </label>

      {isPassword ? (
        <div className="ui-password-input">
          {input}
          <button
            type="button"
            className="ui-password-toggle"
            aria-label={passwordVisible ? 'Скрыть введённые символы' : 'Показать введённые символы'}
            title={passwordVisible ? 'Скрыть пароль' : 'Показать пароль'}
            aria-controls={inputId}
            aria-pressed={passwordVisible}
            disabled={props.disabled}
            onClick={() => setPasswordVisible((visible) => !visible)}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
              {passwordVisible && <path d="m3 3 18 18" />}
            </svg>
          </button>
        </div>
      ) : (
        input
      )}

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
