import type { PlaceInput, PlaceKind, VisitInput } from '@/api/generated';
import { useText } from '@/lib/useText';
import { PeoplePicker } from '@/plan/PeoplePicker';
import { Field, inputClass, More } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  digitsOf,
  groupText,
  kindText,
  mostName,
  mostReview,
  mostWith,
  placeGroups,
  priceSigns,
  prices,
  starsText,
} from './rules';

/** "$$" with the signs up to four faint after it. */
export function Price({ price }: { price: number }) {
  const t = useText();
  return (
    <span role="img" aria-label={t('Places_PriceOf', price)} className="tabular-nums">
      {priceSigns(price)}
      <span className="opacity-35">{priceSigns(prices.length - price)}</span>
    </span>
  );
}

export function Stars({ stars }: { stars: number }) {
  const t = useText();
  const { format } = useServer();
  return (
    <span role="img" aria-label={t('Places_StarsOf', format.number(stars, digitsOf(stars)))} className="text-warn">
      {starsText(stars)}
    </span>
  );
}

/** The name, the type and the price of a place. */
export function PlaceFields({
  value,
  onChange,
}: {
  value: Pick<PlaceInput, 'name' | 'kind' | 'price'>;
  onChange: (value: Pick<PlaceInput, 'name' | 'kind' | 'price'>) => void;
}) {
  const t = useText();
  return (
    <>
      <Field label={t('Places_Name')}>
        <input
          value={value.name}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
          maxLength={mostName}
          autoComplete="off"
          className={inputClass}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Places_Kind')}>
          <select
            value={value.kind}
            onChange={(event) => onChange({ ...value, kind: event.target.value as PlaceKind })}
            className={inputClass}
          >
            {placeGroups.map(({ group, kinds }) => (
              <optgroup key={group} label={t(groupText(group))}>
                {kinds.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(kindText(kind))}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <Field label={t('Places_Price')}>
          <select
            value={value.price ?? ''}
            onChange={(event) => onChange({ ...value, price: Number(event.target.value) || null })}
            className={inputClass}
          >
            <option value="">{t('Places_NoPrice')}</option>
            {prices.map((price) => (
              <option key={price} value={price}>
                {priceSigns(price)}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </>
  );
}

/** Stars, the day, the review and who was there too. */
export function VisitFields({ value, onChange }: { value: VisitInput; onChange: (value: VisitInput) => void }) {
  const t = useText();
  const { format } = useServer();
  return (
    <>
      <fieldset>
        <legend className="mb-1.5 text-small font-medium">{t('Places_Stars')}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((stars) => (
            <button
              key={stars}
              type="button"
              aria-label={t('Places_StarsOf', stars)}
              aria-pressed={value.stars === stars}
              onClick={() => onChange({ ...value, stars })}
              className="size-11 rounded-control text-[1.75rem] leading-none text-warn hover:bg-hover"
            >
              {stars <= value.stars ? '★' : '☆'}
            </button>
          ))}
        </div>
      </fieldset>
      <Field label={t('Places_Day')}>
        <input
          type="date"
          value={value.day}
          min="1950-01-01"
          max={format.dateOf(new Date())}
          onChange={(event) => onChange({ ...value, day: event.target.value })}
          className={inputClass}
        />
      </Field>
      <Field label={t('Places_Review')}>
        <textarea
          value={value.text ?? ''}
          onChange={(event) => onChange({ ...value, text: event.target.value })}
          maxLength={mostReview}
          rows={4}
          className={`${inputClass} py-2`}
        />
      </Field>
      <More label={`${t('Places_With')}${value.with?.length ? ` · ${value.with.length}` : ''}`}>
        <PeoplePicker
          value={value.with ?? []}
          max={mostWith}
          onChange={(members) => onChange({ ...value, with: members })}
        />
      </More>
    </>
  );
}
