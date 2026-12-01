'use client';

import { useState, type ReactNode } from 'react';
import { Button } from '@colina/ui';

type PartnersMarqueeProps = {
  children: ReactNode;
  pauseLabel: string;
  playLabel: string;
};

/**
 * The scrolling partners track plus the explicit pause control WCAG 2.2.2
 * requires for content that moves for more than five seconds.
 *
 * The track is CSS-only (see `globals.css`); this wrapper contributes the one
 * piece of state the CSS cannot express on its own. `data-paused` on the
 * wrapper pauses the animation, so the control does not have to reach into the
 * track or re-render the partner cards. Hover and focus pause the strip too,
 * and reduced motion replaces it with the static grid, where the control is
 * hidden because there is nothing to pause.
 *
 * `dir="ltr"` stays on the strip itself: the logos are wordmarks in a fixed
 * order and the loop is a fixed -50% offset. The button is outside it so its
 * own label follows the page's direction.
 */
export function PartnersMarquee({
  children,
  pauseLabel,
  playLabel,
}: PartnersMarqueeProps) {
  const [paused, setPaused] = useState(false);

  return (
    <div className="mt-12" data-paused={paused ? 'true' : undefined}>
      <div className="mb-3 flex justify-end motion-reduce:hidden">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? playLabel : pauseLabel}
        </Button>
      </div>
      <div className="colina-partners-marquee" dir="ltr">
        {children}
      </div>
    </div>
  );
}
