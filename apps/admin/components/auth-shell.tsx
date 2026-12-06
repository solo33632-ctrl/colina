import Image from 'next/image';
import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { Icon, type IconName } from './icons';

// The four capability rows are plain labels on purpose: no numbers, no
// promises. The icons are decorative and hidden from assistive technology.
const CAPABILITIES: Array<{
  key: 'machines' | 'categories' | 'requests' | 'maintenance';
  icon: IconName;
}> = [
  { key: 'machines', icon: 'machines' },
  { key: 'categories', icon: 'categories' },
  { key: 'requests', icon: 'leads' },
  { key: 'maintenance', icon: 'services' },
];

// Shared frame for the three unauthenticated screens (login, forgot password,
// reset password). It is a full-page neutral background with one centered
// card: the form column and a CSS-only brand panel. The public branch of
// AdminAppShell renders these pages without the admin header/footer, so the
// card owns the whole viewport.
export async function AuthShell({
  title,
  description,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  const t = await getTranslations('Auth');
  const nav = await getTranslations('Nav');

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen items-center justify-center bg-stone-50 px-4 py-8 outline-none sm:px-6 lg:py-12"
    >
      <div className="w-full max-w-5xl">
        <div
          data-testid="auth-card"
          className="overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl shadow-stone-300/60"
        >
          <div className="grid md:min-h-[35rem] md:grid-cols-2">
            <aside
              data-testid="auth-brand-panel"
              className="relative order-1 flex items-center overflow-hidden bg-gradient-to-br from-brand-600 via-brand-800 to-stone-900 px-6 py-5 text-white md:order-2 md:p-14"
            >
              {/* Texture: a faint dot grid plus one soft glow in the top
                  corner. The text block is deliberately below the glow so the
                  gradient behind every label stays darker than brand-600. */}
              <div
                data-testid="auth-brand-texture"
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 100% 0%, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0) 35%), radial-gradient(rgba(255, 255, 255, 0.09) 1px, transparent 1.4px)',
                  backgroundSize: '100% 100%, 20px 20px',
                }}
              />

              <div className="relative mx-auto w-full md:max-w-sm">
                <div className="flex items-center gap-3 md:block">
                  <span className="inline-flex shrink-0 rounded-2xl bg-white p-2 shadow-lg shadow-stone-950/20 md:p-3">
                    <Image
                      src="/logo.png"
                      alt={nav('brand')}
                      width={773}
                      height={534}
                      priority
                      className="h-8 w-auto md:h-14"
                    />
                  </span>
                  <p className="text-base font-semibold leading-snug text-white md:mt-8 md:text-2xl">
                    {t('brandPanel.title')}
                  </p>
                </div>

                {/* The divider and the list share the wrapper width, so the
                    whole block reads as one group under the heading. */}
                <div
                  aria-hidden="true"
                  className="mt-8 hidden border-t border-white/25 md:block"
                />
                <ul className="mt-6 hidden w-full space-y-3 md:block">
                  {CAPABILITIES.map((capability) => (
                    <li
                      key={capability.key}
                      className="flex items-center gap-3 text-sm font-medium text-white"
                    >
                      <Icon
                        name={capability.icon}
                        className="h-4 w-4 shrink-0"
                      />
                      <span>
                        {t(`brandPanel.capabilities.${capability.key}`)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </aside>

            <section className="order-2 flex flex-col justify-center p-6 sm:p-10 md:order-1 md:p-14">
              <div className="mx-auto w-full max-w-[380px]">
                <h1 className="text-2xl font-semibold tracking-tight text-stone-900 sm:text-3xl">
                  {title}
                </h1>
                {description ? (
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">
                    {description}
                  </p>
                ) : null}
                <div className="mt-7">{children}</div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
