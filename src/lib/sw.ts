/**
 * Enregistrement du service worker dès le démarrage de l'application, quelle que soit la page :
 * une personne qui ajoute Mboolo à son écran d'accueil depuis la page d'accueil (avant toute saisie)
 * doit déjà disposer du fonctionnement hors ligne.
 * La mise à jour reste à l'initiative de l'utilisateur : `needRefresh` alimente le bandeau.
 */
import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

let needRefresh = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

let update: (reload?: boolean) => Promise<void> = async () => undefined;

export function startServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  update = registerSW({
    immediate: true,
    onNeedRefresh() {
      needRefresh = true;
      emit();
    },
    onRegisteredSW(_url, reg) {
      // Vérifie toutes les heures si une nouvelle version a été publiée.
      if (reg) setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
}

export function useServiceWorkerUpdate() {
  const pending = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => needRefresh,
  );
  return {
    needRefresh: pending,
    dismiss: () => {
      needRefresh = false;
      emit();
    },
    apply: () => update(true),
  };
}
