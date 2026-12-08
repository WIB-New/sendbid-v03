/**
 * Bus de sélection de bénéficiaire — la page /beneficiaries/pick est une VRAIE
 * page (retour boss : pas de bottom-sheet). Le flux :
 *   1. transfer/new appelle requestBeneficiary() puis navigue vers /beneficiaries/pick
 *   2. la page pick affiche la liste, et au tap appelle resolveBeneficiary(b) + retour
 */
type Beneficiary = any;

let resolver: ((b: Beneficiary | null) => void) | null = null;

export function requestBeneficiary(): Promise<Beneficiary | null> {
  return new Promise((resolve) => {
    // Une sélection déjà en attente est abandonnée — sinon sa promesse
    // resterait pendante jusqu'au timeout (fuite mémoire + état mort).
    if (resolver) resolver(null);
    // Sécurité : si l'utilisateur revient sans choisir (back hardware / flèche),
    // la promesse ne doit pas rester pendante — timeout long, résolution null.
    const timeout = setTimeout(() => { resolver = null; resolve(null); }, 10 * 60 * 1000);
    resolver = (b) => {
      clearTimeout(timeout);
      resolver = null;
      resolve(b);
    };
  });
}

export function resolveBeneficiary(b: Beneficiary): void {
  if (resolver) resolver(b);
}
