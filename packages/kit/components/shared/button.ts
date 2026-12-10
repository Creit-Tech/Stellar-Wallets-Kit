import { html } from "htm/preact";
import type { VNode } from "preact";
import { cx, tw } from "../twind.js";

export type ButtonProps = {
  styles?: string;
  classes?: string;
  size: ButtonSize;
  mode: ButtonMode;
  shape: ButtonShape;
  children: any;
  onClick: () => any;
  /** Accessible label for icon-only buttons. */
  ariaLabel?: string;
};

export enum ButtonSize {
  xs = "xs",
  sm = "sm",
  md = "md",
  lg = "lg",
  xl = "xl",
}

export enum ButtonMode {
  primary = "primary",
  secondary = "secondary",
  destructive = "destructive",
  ghost = "ghost",
  free = "free",
}

export enum ButtonShape {
  regular = "regular",
  icon = "icon",
}

const defaultClasses =
  "flex items-center justify-center gap-1 border font-default font-semibold cursor-pointer transition-[color,background-color,border-color,box-shadow] duration-100 ease-sds focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none";

export function Button({
  size = ButtonSize.md,
  mode = ButtonMode.primary,
  shape = ButtonShape.regular,
  classes,
  styles,
  children,
  onClick,
  ariaLabel,
}: ButtonProps): VNode {
  const ghostStyle =
    shape === ButtonShape.icon
      ? "border-transparent bg-transparent text-gray hover:opacity-60 focus-visible:opacity-100 focus-visible:shadow-surface-focus"
      : "border-transparent bg-transparent text-foreground-secondary hover:bg-light hover:text-foreground focus-visible:bg-light focus-visible:text-foreground focus-visible:shadow-surface-focus";

  const modeStyle: string = cx({
    "border-primary bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover focus-visible:border-primary-hover focus-visible:bg-primary-hover focus-visible:shadow-focus active:border-primary-hover active:bg-primary-hover":
      mode === ButtonMode.primary,
    // The kit's legacy secondary mode is visually closest to SDS's tertiary button.
    "border-border bg-background text-foreground hover:border-light-gray hover:bg-light focus-visible:border-border focus-visible:bg-light focus-visible:shadow-surface-focus active:border-light-gray active:bg-light":
      mode === ButtonMode.secondary,
    "border-danger bg-danger text-white hover:border-danger-hover hover:bg-danger-hover focus-visible:border-danger-hover focus-visible:bg-danger-hover focus-visible:shadow-danger-focus active:border-danger-hover active:bg-danger-hover":
      mode === ButtonMode.destructive,
    [ghostStyle]: mode === ButtonMode.ghost,
  });

  const sizeStyle: string = cx({
    "text-xs leading-5": size === ButtonSize.xs || size === ButtonSize.sm,
    "text-sm leading-[1.375rem]": size === ButtonSize.md || size === ButtonSize.lg,
    "text-base leading-6": size === ButtonSize.xl,
  });

  const sizing: string = cx({
    "h-[1.625rem] px-2 py-1 rounded-sm":
      shape === ButtonShape.regular && (size === ButtonSize.xs || size === ButtonSize.sm),
    "h-8 px-2.5 py-1.5 rounded-md": shape === ButtonShape.regular && size === ButtonSize.md,
    "h-10 px-3 py-2 rounded-default": shape === ButtonShape.regular && size === ButtonSize.lg,
    "h-12 px-4 py-3 rounded-default": shape === ButtonShape.regular && size === ButtonSize.xl,
    "h-[1.625rem] w-[1.625rem] p-0 rounded-full":
      shape === ButtonShape.icon && (size === ButtonSize.xs || size === ButtonSize.sm),
    "h-8 w-8 p-0 rounded-full": shape === ButtonShape.icon && size === ButtonSize.md,
    "h-10 w-10 p-0 rounded-full": shape === ButtonShape.icon && size === ButtonSize.lg,
    "h-12 w-12 p-0 rounded-full": shape === ButtonShape.icon && size === ButtonSize.xl,
  });

  const theme: string = mode === ButtonMode.free ? "" : tw(cx(defaultClasses, modeStyle, sizeStyle, sizing));

  return html`
    <button
      aria-label="${ariaLabel}"
      onClick="${() => onClick()}"
      type="button"
      style="${styles}"
      class="${theme} ${classes}"
    >
      ${children}
    </button>
  `;
}
