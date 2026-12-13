import { forwardRef } from "react";

type IconButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Accessible name; also shown as the tooltip. */
  label: string;
  active?: boolean;
};

/** Icon-only control. The label is both the accessible name and a hover/focus tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton({ label, active, className, children, type, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type ?? "button"}
      aria-label={label}
      data-tip={label}
      data-active={active || undefined}
      className={["icon-btn", className].filter(Boolean).join(" ")}
      {...rest}
    >
      {children}
    </button>
  );
});
