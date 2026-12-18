import { useLocation, useNavigate } from 'react-router';
import { HandCoins, Gift, UserPlus, CirclePlus, ChevronRight } from 'lucide-react';
import { Sheet } from '@/ui/Sheet';
import { useActions } from './ActionsProvider';
import { useAllBundles } from '@/data/hooks';
import { t } from '@/i18n';

export default function QuickSheet({ onClose }: { onClose: () => void }) {
  const { openContribution, openPayout, openAddMember } = useActions();
  const navigate = useNavigate();
  const location = useLocation();
  const bundles = useAllBundles();
  // Sur la page d'une tontine, les actions la présélectionnent.
  const here = /^\/tontines\/([^/]+)$/.exec(location.pathname)?.[1];
  const ctx = bundles?.find((b) => b.tontine.id === here && b.tontine.status === 'active')?.tontine;
  const active = (bundles ?? []).filter((b) => b.tontine.status === 'active');
  const hasRotation = active.some((b) => b.tontine.rules.hasRotation);
  const none = bundles !== undefined && bundles.filter((b) => b.tontine.status !== 'closed').length === 0;

  const items = [
    { key: 'c', Icon: HandCoins, label: t('Une cotisation'), hint: t('Un membre a versé tout ou partie de sa part'), onClick: () => openContribution({ tontineId: ctx?.id }), show: active.length > 0, primary: true },
    { key: 'p', Icon: Gift, label: t('Une distribution'), hint: t('Le bénéficiaire du tour a reçu la somme'), onClick: () => openPayout(ctx?.rules.hasRotation ? ctx.id : undefined), show: hasRotation },
    { key: 'm', Icon: UserPlus, label: t('Un nouveau membre'), hint: t('Ajouter une personne à une tontine'), onClick: () => openAddMember(ctx?.id), show: !none },
    { key: 't', Icon: CirclePlus, label: t('Une nouvelle tontine'), hint: t('Créer un groupe en quelques étapes'), onClick: () => { onClose(); navigate('/tontines/nouvelle'); }, show: true },
  ].filter((i) => i.show);

  return (
    <Sheet open onClose={onClose} title={t('Que voulez-vous enregistrer ?')} description={ctx?.name}>
      {none && <p className="mb-3 text-[15px] text-muted">{t('Commencez par créer une tontine : vous pourrez ensuite enregistrer les cotisations.')}</p>}
      <ul className="flex flex-col gap-2 pb-2">
        {items.map(({ key, Icon, label, hint, onClick, primary }) => (
          <li key={key}>
            <button
              type="button"
              onClick={onClick}
              className={`press flex w-full items-center gap-4 rounded-[18px] px-4 py-3.5 text-left ${primary ? 'bg-forest text-white hover:bg-forest-900' : 'bg-ivory hover:bg-ivory-deep'}`}
            >
              <span className={`flex size-11 shrink-0 items-center justify-center rounded-[14px] ${primary ? 'bg-white/15' : 'bg-surface text-forest'}`}>
                <Icon className="size-[22px]" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[16.5px] font-semibold">{label}</span>
                <span className={`block text-[14px] ${primary ? 'text-white/80' : 'text-muted'}`}>{hint}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 opacity-60" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
