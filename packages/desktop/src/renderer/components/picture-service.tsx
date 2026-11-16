import type { PictureService } from '../../shared/api.ts';
import { t } from '../i18n.tsx';
import { Icon } from './icon.tsx';

/**
 * Who draws a picture and what it costs, under a picture prompt: the service set in Connect AI with its model, billed
 * to the user's key; or ChatGPT (Codex), which draws on the user's ChatGPT plan; or that no service is set up.
 * Nothing while the service is still being looked up.
 */
export function PictureServiceLine({ service }: { service: PictureService | null | undefined }) {
  if (service === undefined) return null;
  if (!service) return <p class="make-picture-service is-off"><Icon name="hazard-sign" /> {t('No picture service is set up. In the library, open Connect AI and choose one under Pictures.')}</p>;
  return (
    <p class="muted make-picture-service">
      <Icon name="info" /> {service.plan
        ? t('{service} draws it on your ChatGPT plan, without a key. It counts against your plan\'s Codex usage.', { service: service.service })
        : service.model ? t('{service} draws it with {model}, billed to your key.', { service: service.service, model: service.model }) : t('{service} draws it, billed to your key.', { service: service.service })}
    </p>
  );
}

/** What to say while a picture is being drawn: Codex takes longer than a picture service asked directly. */
export const drawingNote = (service: PictureService | null | undefined): string =>
  service?.plan ? t('Drawing. With Codex this takes one to two minutes.') : t('Drawing. This usually takes 10 to 60 seconds.');
