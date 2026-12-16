import { Card } from './ui/card';

// Stage 5c: the read-only Arabic/English pair on a review detail page. Both
// languages are shown at once so the owner can compare them before approving;
// the fields are the same long-form content the edit form collects.
export function ReviewContentCard({
  title,
  nameLabel,
  name,
  shortDescriptionLabel,
  shortDescription,
  descriptionLabel,
  description,
  specsLabel,
  specs,
  emptyLabel,
}: {
  title: string;
  nameLabel: string;
  name: string;
  shortDescriptionLabel?: string;
  shortDescription?: string;
  descriptionLabel: string;
  description: string;
  specsLabel?: string;
  specs?: string;
  emptyLabel: string;
}) {
  const value = (text: string) => text.trim() || emptyLabel;

  return (
    <Card title={title}>
      <dl className="mt-4 space-y-4 text-sm">
        <div>
          <dt className="font-medium text-stone-500">{nameLabel}</dt>
          <dd className="mt-1 break-words text-base font-semibold text-stone-900">
            {value(name)}
          </dd>
        </div>
        {shortDescriptionLabel !== undefined ? (
          <div>
            <dt className="font-medium text-stone-500">
              {shortDescriptionLabel}
            </dt>
            <dd className="mt-1 whitespace-pre-wrap leading-relaxed text-stone-700">
              {value(shortDescription ?? '')}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="font-medium text-stone-500">{descriptionLabel}</dt>
          <dd className="mt-1 whitespace-pre-wrap leading-relaxed text-stone-700">
            {value(description)}
          </dd>
        </div>
        {specsLabel !== undefined ? (
          <div>
            <dt className="font-medium text-stone-500">{specsLabel}</dt>
            <dd className="mt-1 whitespace-pre-wrap leading-relaxed text-stone-700">
              {value(specs ?? '')}
            </dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );
}
