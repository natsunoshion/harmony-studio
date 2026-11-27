import React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "../lib/cn";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "primary" | "ghost" | "subtle" | "danger";
  size?: "xs" | "sm" | "md" | "icon";
  active?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "default",
      size = "sm",
      active,
      type = "button",
      ...props
    },
    ref,
  ) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      default:
        "border border-border bg-gradient-to-b from-bg-1 to-bg-2/70 text-text-1 hover:border-border-strong hover:from-bg-2 hover:to-bg-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)]",
      primary:
        "border border-white/15 bg-gradient-to-b from-accent to-accent-hover text-white hover:brightness-110 shadow-[0_2px_10px_color-mix(in_srgb,var(--accent)_35%,transparent),inset_0_1px_0_rgba(255,255,255,0.22)] font-medium",
      subtle:
        "border border-border/60 bg-bg-2/80 text-text-1 hover:bg-bg-3 hover:border-border-strong",
      ghost:
        "border border-transparent bg-transparent text-text-2 hover:bg-bg-2/80 hover:text-text-1",
      danger:
        "border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20",
    };
    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      xs: "h-7 px-2.5 text-[12.5px] rounded-[6px] gap-1",
      sm: "h-8 px-3 text-[13px] rounded-md gap-1.5",
      md: "h-9 px-3.5 text-[13.5px] rounded-md gap-1.5",
      icon: "h-8 w-8 p-0 rounded-md justify-center",
    };
    return (
      <button
        ref={ref}
        type={type}
        data-active={active ? "true" : undefined}
        className={cn(
          "inline-flex items-center justify-center whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-40",
          variants[variant],
          sizes[size],
          active &&
            variant !== "primary" &&
            "border-accent/60 bg-accent-soft text-accent font-medium",
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  compact?: boolean;
  wrapperClassName?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, compact, wrapperClassName, children, ...props }, ref) => (
    <span className={cn("relative inline-flex items-center", wrapperClassName)}>
      <select
        ref={ref}
        className={cn(
          "w-full appearance-none rounded-md border border-border bg-bg-1 text-text-1 transition hover:border-border-strong focus:border-accent focus:outline-none disabled:opacity-45",
          compact
            ? "h-7 pl-2.5 pr-7 text-[12.5px]"
            : "h-8 pl-3 pr-7 text-[13px]",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 h-3 w-3 text-text-3" />
    </span>
  ),
);
Select.displayName = "Select";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  compact?: boolean;
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, compact, invalid, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "w-full min-w-0 rounded-md border bg-bg-0/60 text-text-1 placeholder:text-text-3 transition focus:border-accent focus:bg-bg-1 focus:outline-none disabled:opacity-45",
        invalid ? "border-red-500 focus:border-red-500" : "border-border hover:border-border-strong",
        compact ? "h-6 px-2 text-[11.5px]" : "h-7 px-2.5 text-[12px]",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export function Kbd({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-[20px] items-center justify-center rounded border border-border-strong/70 bg-bg-2 px-1.5 font-mono text-[10px] font-medium text-text-2 shadow-[0_1px_0_rgba(0,0,0,0.12)]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

export function PanelLabel({
  children,
  right,
  className,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-between text-[11px] font-medium tracking-wide text-text-2",
        className,
      )}
    >
      <span>{children}</span>
      {right && <span className="text-[10.5px] font-normal text-text-3">{right}</span>}
    </div>
  );
}
