import {env} from 'cloudflare:workers';
import {telegramWebhook} from '../../../../../../db/community/webhook';

export async function POST(request: Request) {
  return telegramWebhook(request, env.DB, env);
}
