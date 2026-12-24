import { useTranslation } from 'react-i18next';
import { SlideDeck, type DeckSlide } from './SlideDeck';
import type { Release } from './tourCatalog';

/** One slide per new feature, oldest release first; "Show me" takes the user to it, when it has a page. */
export default function WhatsNew({
  releases,
  onDone,
  onShowMe,
}: {
  releases: Release[];
  onDone: () => void;
  onShowMe: (route: string) => void;
}) {
  const { t } = useTranslation();

  const slides: DeckSlide[] = releases.flatMap((r) =>
    r.features.map(({ key, art, route }) => ({
      key,
      art,
      title: t(`onboarding.releases.${key}.title`),
      body: t(`onboarding.releases.${key}.body`),
      action: route ? { label: t('onboarding.controls.showMe'), onClick: () => onShowMe(route) } : undefined,
    })),
  );

  return (
    <SlideDeck
      slides={slides}
      eyebrow={t('onboarding.controls.whatsNew')}
      finishLabel={t('onboarding.controls.done')}
      onFinish={onDone}
      onSkip={onDone}
    />
  );
}
