/**
 * Public types of `@oddy-ink/react`. Types only, so this file costs nothing at run time.
 */
import type { ForwardRefExoticComponent, RefAttributes, SVGProps } from "react";

/** The five finishes. Every icon has the first four. Only some icons have Frost. */
export type IconVariant = "outline" | "filled" | "duotone" | "duo-stroke" | "frost";

/** Corner style. Frost has one corner style and ignores this. */
export type IconCorner = "rounded" | "sharp";

type SvgProps = Omit<SVGProps<SVGSVGElement>, "children" | "color" | "ref" | "strokeWidth">;

export interface OddyIconProps extends SvgProps {
  /** Finish. Default `outline`. `frost` draws Outline on an icon whose `hasFrost` is false. */
  variant?: IconVariant;
  /** Default `rounded`. Ignored by Frost. */
  corner?: IconCorner;
  /** Width and height: a number of pixels or a CSS length such as `"1em"`. Default `24`. */
  size?: number | string;
  /**
   * Line finishes: any CSS colour. Default: the text colour around the icon.
   * Frost: a six-digit hex colour that the plate and face colours are derived from.
   */
  color?: string;
  /** Line thickness on the 24 unit grid. Default `1.25`. Ignored by Frost. */
  strokeWidth?: number;
  /** Keeps the line `strokeWidth` pixels thick at any numeric `size`. Default `false`. */
  absoluteStrokeWidth?: boolean;
  /** Frost only: colour of the rear shape. Default `#0B5CFF`. */
  plate?: string;
  /** Frost only: colour of the front shape. Default `#B3CBFF`. */
  face?: string;
  /** Accessible name. Turns the icon from decoration into a labelled image. */
  title?: string;
}

/**
 * An icon component. `hasFrost` says whether `variant="frost"` draws Frost or
 * falls back to Outline, and each icon declares it as `true` or `false`.
 */
export type OddyIcon<Frost extends boolean = boolean> = ForwardRefExoticComponent<
  OddyIconProps & RefAttributes<SVGSVGElement>
> & {
  /** True when this icon has the Frost finish. */
  readonly hasFrost: Frost;
  /** The icon's name in kebab case, such as `arrow-left`. */
  readonly iconName: string;
};
