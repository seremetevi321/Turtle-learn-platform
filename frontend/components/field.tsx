import { InputHTMLAttributes } from "react";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
}

export function Field({ label, error, id, ...props }: FieldProps) {
  return (
    <label className="block" htmlFor={id}>
      <span className="text-sm font-medium text-foreground/80">{label}</span>
      <input
        id={id}
        className="mt-1.5 w-full rounded-xl border border-border-subtle bg-surface px-4 py-3 text-foreground transition-colors placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-4 focus:ring-primary/15"
        {...props}
      />
      {error && <span className="mt-1 block text-sm text-danger">{error}</span>}
    </label>
  );
}
