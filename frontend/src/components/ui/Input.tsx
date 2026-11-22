import React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export function Input({ label, error, id, className, ...props }: InputProps) {
  const inputId = id ?? (label ? `input-${label.toLowerCase().replace(/\s+/g, "-")}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-semibold text-[var(--sage-800)]">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? "true" : undefined}
        className={cn(
          "w-full rounded-[12px] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--sage-800)] placeholder:text-[var(--text-muted)] border focus:outline-none focus:ring-2 focus:ring-[var(--sage-600)] disabled:opacity-50 disabled:cursor-not-allowed",
          error ? "border-[var(--terra-600)]" : "border-[var(--border-strong)]",
          className
        )}
        {...props}
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-[var(--terra-600)]">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export function Textarea({ label, error, id, className, ...props }: TextareaProps) {
  const areaId = id ?? (label ? `textarea-${label.toLowerCase().replace(/\s+/g, "-")}` : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={areaId} className="block text-sm font-semibold text-[var(--sage-800)]">
          {label}
        </label>
      )}
      <textarea
        id={areaId}
        aria-invalid={error ? "true" : undefined}
        className={cn(
          "w-full rounded-[12px] bg-[var(--surface)] px-3.5 py-2.5 text-base text-[var(--sage-800)] placeholder:text-[var(--text-muted)] border focus:outline-none focus:ring-2 focus:ring-[var(--sage-600)] disabled:opacity-50 disabled:cursor-not-allowed",
          error ? "border-[var(--terra-600)]" : "border-[var(--border-strong)]",
          className
        )}
        {...props}
      />
      {error && (
        <p role="alert" className="text-sm font-semibold text-[var(--terra-600)]">
          {error}
        </p>
      )}
    </div>
  );
}
