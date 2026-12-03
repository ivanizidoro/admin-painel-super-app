import { useState, type InputHTMLAttributes } from 'react';

type PasswordFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label: string;
  helpText?: string;
};

export default function PasswordField({ label, helpText, ...inputProps }: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="password-field">
      {label}
      <span className="password-field-control">
        <input {...inputProps} type={visible ? 'text' : 'password'} />
        <button
          className="password-visibility"
          type="button"
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? 'Ocultar' : 'Mostrar'}
        </button>
      </span>
      {helpText && <small>{helpText}</small>}
    </label>
  );
}
