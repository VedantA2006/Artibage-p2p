"use client";

import React from "react";

export function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card text-card-foreground shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("flex flex-col space-y-1.5 p-4 sm:p-5 pb-3", className)}>
      {children}
    </div>
  );
}

export function CardTitle({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <h3
      className={cn(
        "text-base font-semibold leading-snug tracking-tight text-foreground",
        className
      )}
    >
      {children}
    </h3>
  );
}

export function CardDescription({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <p className={cn("text-[13px] text-muted-foreground leading-relaxed", className)}>
      {children}
    </p>
  );
}

export function CardContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <div className={cn("p-4 sm:p-5 pt-0", className)}>{children}</div>;
}

type BadgeTone =
  | "default"
  | "secondary"
  | "green"
  | "red"
  | "blue"
  | "amber"
  | "gray"
  | "outline";

export function Badge({
  label,
  tone = "gray",
  className,
}: {
  label: string;
  tone?: BadgeTone | string;
  className?: string;
}) {
  const styles: Record<string, string> = {
    default: "bg-primary/12 text-primary border-primary/30",
    secondary: "bg-secondary text-secondary-foreground border-border",
    outline: "bg-background text-foreground border-border",
    green:
      "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35",
    red: "bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/35",
    blue: "bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-500/35",
    amber:
      "bg-amber-500/15 text-amber-900 dark:text-amber-300 border-amber-500/35",
    gray: "bg-muted text-foreground/85 border-border",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight whitespace-nowrap",
        styles[tone] || styles.gray,
        className
      )}
    >
      {label}
    </span>
  );
}

export function Button({
  variant = "default",
  size = "md",
  className,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md" | "icon";
}) {
  const variants = {
    default:
      "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
    secondary:
      "bg-secondary text-secondary-foreground hover:bg-secondary/80 border border-border",
    outline:
      "border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground",
    ghost: "text-foreground hover:bg-accent hover:text-accent-foreground",
    destructive:
      "bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-sm",
  };
  const sizes = {
    sm: "h-8 px-3 text-xs rounded-md",
    md: "h-9 px-3.5 text-[13px] rounded-lg",
    icon: "h-9 w-9 rounded-lg justify-center",
  };
  return (
    <button
      {...props}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={cn(
        "flex h-9 w-full rounded-lg border border-input bg-background px-3 py-1.5 text-[13px] text-foreground shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={cn(
        "flex h-9 rounded-lg border border-input bg-background px-3 py-1.5 text-[13px] text-foreground shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
    >
      {children}
    </select>
  );
}
