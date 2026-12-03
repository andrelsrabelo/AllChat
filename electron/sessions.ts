import { session, shell, Session } from 'electron';
import { Account, BROWSER_UA } from '../shared/types';

const prepared = new Set<string>();

/** Credenciais de proxy por partição, usadas no evento `login` do app. */
export const proxyCredentials = new Map<
  string,
  { username: string; password: string }
>();

const ALLOWED_PERMISSIONS = new Set([
  'media',
  'audioCapture',
  'videoCapture',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
  'background-sync',
]);

/**
 * Quem notifica é o próprio site (WhatsApp/Telegram Web): a notificação dele
 * traz remetente e prévia, coisa que um contador de não lidas não tem.
 *
 * Como consequência, "silenciar" e o interruptor geral precisam agir sobre a
 * permissão `notifications` da partição — cortar só o áudio deixaria os toasts
 * passando. Os handlers consultam esta política a cada chamada, então a troca
 * vale na hora, sem recarregar a aba.
 */
const policy = {
  enabled: true,
  mutedPartitions: new Set<string>(),
};

export function setNotificationPolicy(
  enabled: boolean,
  mutedPartitions: string[],
): void {
  policy.enabled = enabled;
  policy.mutedPartitions = new Set(mutedPartitions);
}

function notificationsAllowed(partition: string): boolean {
  return policy.enabled && !policy.mutedPartitions.has(partition);
}

function applyProxy(ses: Session, account: Account) {
  if (!account.proxy?.rules) {
    void ses.setProxy({ mode: 'direct' });
    return;
  }

  let rules = account.proxy.rules.trim();

  // Extrai user:pass@ da URL — o Chromium não aceita credenciais embutidas nas
  // regras de proxy; elas precisam ser respondidas no evento `login`.
  const match = rules.match(/^(\w+:\/\/)([^@/]+):([^@/]+)@(.+)$/);
  if (match) {
    const [, scheme, username, password, hostPart] = match;
    proxyCredentials.set(account.partition, {
      username: decodeURIComponent(username),
      password: decodeURIComponent(password),
    });
    rules = `${scheme}${hostPart}`;
  }

  void ses.setProxy({
    proxyRules: rules,
    proxyBypassRules: account.proxy.bypass || '<local>',
  });
}

/**
 * Configura a `Session` de uma conta. Idempotente para o que é permanente
 * (UA, permissões, links externos) e sempre reaplica o proxy, que pode mudar
 * quando o usuário edita a conta.
 */
export function prepareSession(account: Account): void {
  const ses = session.fromPartition(account.partition, { cache: true });

  applyProxy(ses, account);

  if (prepared.has(account.partition)) return;
  prepared.add(account.partition);

  ses.setUserAgent(BROWSER_UA);

  const { partition } = account;

  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    if (permission === 'notifications') {
      return callback(notificationsAllowed(partition));
    }
    callback(ALLOWED_PERMISSIONS.has(permission));
  });

  ses.setPermissionCheckHandler((_wc, permission) => {
    if (permission === 'notifications') return notificationsAllowed(partition);
    return ALLOWED_PERMISSIONS.has(permission);
  });

  ses.on('will-download', (_event, item) => {
    item.once('done', (_e, state) => {
      if (state === 'completed') shell.beep();
    });
  });
}

/** Apaga cookies, storage e cache da conta — força um novo QR Code. */
export async function clearSession(partition: string): Promise<void> {
  const ses = session.fromPartition(partition);
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  proxyCredentials.delete(partition);
  prepared.delete(partition);
}
