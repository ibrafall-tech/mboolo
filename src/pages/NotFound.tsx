import { ButtonLink } from '@/ui/Button';
import { EmptyState } from '@/ui/misc';
import { t } from '@/i18n';

export default function NotFound() {
  return (
    <div className="pt-16">
      <EmptyState title={t('Cette page n’existe pas')} action={<ButtonLink to="/">{t('Retour à l’accueil')}</ButtonLink>}>
        {t('Le lien est peut-être incomplet. Vos données ne sont pas concernées.')}
      </EmptyState>
    </div>
  );
}
