// What someone agrees to when joining the waitlist. Changing the text means
// a new version: POST /waitlist only accepts the current one, and each entry
// keeps the version it accepted (LGPD art. 8).
export const WAITLIST_CONSENT_VERSION = '2027-01-02';

export const WAITLIST_CONSENT_TEXT =
  'Concordo que o CodeXLogi guarde meu email, meu nome e como conheci o app ' +
  'só para me convidar para o teste beta e me avisar sobre ele. Posso ' +
  'pedir para sair da lista a qualquer momento, e meus dados são apagados.';
