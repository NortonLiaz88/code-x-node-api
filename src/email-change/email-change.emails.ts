import { Mail } from 'src/password-reset/mailer';

const lines = (...text: string[]) => text.join('\n');

/** To the current email: the code, and what to do if it wasn't them. */
export const codeEmail = (
  to: string,
  newEmail: string,
  code: string,
  ttlMinutes: number,
): Mail => ({
  to,
  subject: 'Código para trocar o email no CodeXLogi',
  text: lines(
    'Olá!',
    '',
    'Recebemos um pedido para trocar o email da sua conta no CodeXLogi.',
    `Novo email: ${newEmail}`,
    '',
    `Código: ${code}`,
    '',
    'Digite este código no app.',
    `O código vale por ${ttlMinutes} minutos e só pode ser usado uma vez.`,
    '',
    'Se não foi você que pediu, ignore este email: o email da conta não muda.',
    'Depois, troque a sua senha no app.',
  ),
});

/** To the address that is no longer the account's. */
export const changedEmailToOld = (
  to: string,
  newEmail: string,
  support: string,
): Mail => ({
  to,
  subject: 'O email da sua conta no CodeXLogi mudou',
  text: lines(
    'Olá!',
    '',
    'O email da sua conta no CodeXLogi mudou.',
    `Novo email: ${newEmail}`,
    '',
    'Para entrar no app, use o novo email. A senha continua a mesma.',
    '',
    `Se não foi você que trocou, escreva para ${support}.`,
  ),
});

/** To the address that is now the account's. */
export const changedEmailToNew = (
  to: string,
  maskedOldEmail: string,
  support: string,
): Mail => ({
  to,
  subject: 'Este é o novo email da sua conta no CodeXLogi',
  text: lines(
    'Olá!',
    '',
    'Este agora é o email da sua conta no CodeXLogi.',
    `O email anterior era ${maskedOldEmail}.`,
    '',
    'Para entrar no app, use este email. A senha continua a mesma.',
    '',
    `Se você não pediu esta troca, escreva para ${support}.`,
  ),
});
