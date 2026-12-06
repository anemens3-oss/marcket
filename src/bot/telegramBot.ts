import crypto from 'crypto';
import { Bot, InlineKeyboard } from 'grammy';
import { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders, users } from '../db/schema.ts';
import {
  processTelegramStarsPayment,
  upsertUserByAuth,
} from '../db/repository.ts';

let botInstance: Bot | null = null;

export function getTelegramBot(): Bot | null {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !token.trim()) {
    return null;
  }

  if (!botInstance) {
    botInstance = new Bot(token.trim());
    registerBotHandlers(botInstance);
  }
  return botInstance;
}

function getMiniAppUrl(): string {
  return process.env.APP_URL || 'https://t.me';
}

function registerBotHandlers(bot: Bot) {
  const openMarketKeyboard = () =>
    new InlineKeyboard().webApp('OPEN MARKET X', getMiniAppUrl());

  // /start
  bot.command('start', async (ctx) => {
    const from = ctx.from;
    if (from) {
      await upsertUserByAuth({
        uid: `tg:${from.id}`,
        telegramId: String(from.id),
        username: from.username || null,
        firstName: from.first_name || 'Пользователь',
        lastName: from.last_name || null,
        email: null,
      });
    }

    await ctx.reply(
      [
        '<b>MARKET X — INDUSTRIAL DIGITAL MARKETPLACE</b>',
        '',
        'Добро пожаловать в маркетплейс цифровых игровых товаров внутри Telegram.',
        '• Скины CS2, артефакты Dota 2, лицензионные ключи и DLC',
        '• Оплата исключительно в <b>Telegram Stars (XTR)</b>',
        '• Прозрачная комиссия площадки: <b>2%</b>',
        '• Автоматическая выдача после подтверждения оплаты',
      ].join('\n'),
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /shop
  bot.command('shop', async (ctx) => {
    await ctx.reply(
      'Откройте каталог <b>MARKET X</b> для поиска скинов CS2, предметов Dota 2 и цифровых ключей:',
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /profile
  bot.command('profile', async (ctx) => {
    const from = ctx.from;
    if (!from) return;
    const dbUser = await upsertUserByAuth({
      uid: `tg:${from.id}`,
      telegramId: String(from.id),
      username: from.username || null,
      firstName: from.first_name || 'Пользователь',
      lastName: from.last_name || null,
      email: null,
    });
    await ctx.reply(
      `<b>Профиль MARKET X</b>\nTelegram ID: <code>${from.id}</code>\nРоль: <b>${dbUser.role}</b>\nСтатус: ${dbUser.isBlocked ? 'Заблокирован' : 'Активен'}`,
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /seller
  bot.command('seller', async (ctx) => {
    await ctx.reply(
      '<b>Кабинет продавца MARKET X</b>\nЛюбой верифицированный пользователь Telegram может размещать разрешённые цифровые товары. Комиссия площадки составляет 2%. Учёт ведётся в неизменяемом финансовом журнале.',
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /orders
  bot.command('orders', async (ctx) => {
    await ctx.reply(
      '<b>Ваши заказы и цифровые товары</b>\nПерейдите в раздел «Заказы» внутри Mini App для получения ключей, защищённых ссылок и файлов по оплаченным заказам.',
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /support
  bot.command('support', async (ctx) => {
    await ctx.reply(
      '<b>Служба поддержки MARKET X</b>\nВы можете создать обращение в разделе «Поддержка» внутри Mini App или указать номер заказа (формат MX-...).',
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /paysupport
  bot.command('paysupport', async (ctx) => {
    await ctx.reply(
      '<b>Платёжная поддержка Telegram Stars (XTR)</b>\nВсе платежи обрабатываются через официальный механизм Telegram Payments (XTR). По вопросам возврата (refundStarPayment) создайте тикет с категорией PAYMENT в приложении.',
      {
        parse_mode: 'HTML',
        reply_markup: openMarketKeyboard(),
      }
    );
  });

  // /terms
  bot.command('terms', async (ctx) => {
    await ctx.reply(
      '<b>Пользовательское соглашение MARKET X</b>\n1. Разрешена продажа только легальных цифровых товаров, скинов и ключей.\n2. Запрещены обход защиты, кража и передача чужих аккаунтов.\n3. Оплата производится в Telegram Stars (XTR), комиссия площадки — 2%.',
      { parse_mode: 'HTML' }
    );
  });

  // /privacy
  bot.command('privacy', async (ctx) => {
    await ctx.reply(
      '<b>Политика конфиденциальности MARKET X</b>\nМы проверяем подлинность Telegram initData и сохраняем только Telegram ID, имя, username и историю транзакций для выполнения заказов и предотвращения мошенничества.',
      { parse_mode: 'HTML' }
    );
  });

  // Telegram Stars pre_checkout_query verification
  bot.on('pre_checkout_query', async (ctx) => {
    try {
      const query = ctx.preCheckoutQuery;
      const payload = query.invoice_payload;
      const ordRows = await db
        .select()
        .from(orders)
        .where(eq(orders.invoicePayload, payload))
        .limit(1);

      const ord = ordRows[0];
      if (!ord) {
        await ctx.answerPreCheckoutQuery(false, {
          error_message: 'Заказ не найден в системе MARKET X.',
        });
        return;
      }

      if (ord.status !== 'PENDING_PAYMENT') {
        await ctx.answerPreCheckoutQuery(false, {
          error_message: 'Этот заказ уже оплачен или отменён.',
        });
        return;
      }

      if (query.currency !== 'XTR' || query.total_amount !== ord.totalStars) {
        await ctx.answerPreCheckoutQuery(false, {
          error_message: 'Несовпадение суммы или валюты заказа (требуется XTR).',
        });
        return;
      }

      await ctx.answerPreCheckoutQuery(true);
    } catch (error) {
      console.error('pre_checkout_query error:', error);
      await ctx.answerPreCheckoutQuery(false, {
        error_message: 'Внутренняя ошибка проверки заказа. Попробуйте позже.',
      });
    }
  });

  // Telegram Stars successful_payment handler
  bot.on('message:successful_payment', async (ctx) => {
    try {
      const sp = ctx.message.successful_payment;
      const result = await processTelegramStarsPayment({
        invoicePayload: sp.invoice_payload,
        telegramPaymentChargeId: sp.telegram_payment_charge_id,
        providerPaymentChargeId: sp.provider_payment_charge_id,
        totalAmountStars: sp.total_amount,
        currency: sp.currency,
        rawMeta: {
          telegramUserId: ctx.from?.id,
          chatId: ctx.chat?.id,
        },
      });

      if (!result.alreadyProcessed && result.order) {
        await ctx.reply(
          `<b>Оплата подтверждена!</b>\nЗаказ: <code>${result.order.orderNumber}</code>\nСумма: <b>${result.order.totalStars} XTR</b>\nЦифровой товар доступен в разделе «Заказы» внутри MARKET X.`,
          {
            parse_mode: 'HTML',
            reply_markup: openMarketKeyboard(),
          }
        );
      }
    } catch (error) {
      console.error('successful_payment processing error:', error);
    }
  });
}

/**
 * Verifies X-Telegram-Bot-Api-Secret-Token header using timing-safe comparison.
 */
export function verifyWebhookSecretHeader(providedSecret: string | undefined): boolean {
  const configuredSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!configuredSecret || !configuredSecret.trim()) {
    return false;
  }
  if (!providedSecret) {
    return false;
  }
  const a = Buffer.from(providedSecret);
  const b = Buffer.from(configuredSecret.trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Express route handler for Telegram Webhook with secret token verification.
 */
export async function handleTelegramWebhookRequest(req: Request, res: Response) {
  const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
  const provided = Array.isArray(secretHeader) ? secretHeader[0] : secretHeader;

  if (!verifyWebhookSecretHeader(provided)) {
    return res.status(401).json({
      error: 'Unauthorized webhook request: invalid X-Telegram-Bot-Api-Secret-Token',
    });
  }

  try {
    const update = req.body;

    // Direct support for pre_checkout_query & successful_payment updates even if bot instance is initializing
    if (update?.message?.successful_payment) {
      const sp = update.message.successful_payment;
      const result = await processTelegramStarsPayment({
        invoicePayload: sp.invoice_payload,
        telegramPaymentChargeId: sp.telegram_payment_charge_id,
        providerPaymentChargeId: sp.provider_payment_charge_id,
        totalAmountStars: sp.total_amount,
        currency: sp.currency,
        rawMeta: { updateId: update.update_id },
      });
      return res.status(200).json({
        ok: true,
        alreadyProcessed: result.alreadyProcessed,
        orderNumber: result.order?.orderNumber,
      });
    }

    const bot = getTelegramBot();
    if (bot) {
      if (!bot.isInited()) {
        await bot.init();
      }
      await bot.handleUpdate(update);
    }

    return res.status(200).json({ ok: true });
  } catch (error: any) {
    console.error('Telegram webhook error:', error);
    return res.status(500).json({ error: 'Ошибка обработки webhook-обновления' });
  }
}

/**
 * Creates a Telegram Stars (XTR) invoice link via Telegram Bot API createInvoiceLink
 * when TELEGRAM_BOT_TOKEN is configured.
 */
export async function createTelegramStarsInvoiceLink(params: {
  title: string;
  description: string;
  invoicePayload: string;
  amountStars: number;
}): Promise<{ invoiceUrl: string | null; mode: 'LIVE_BOT_API' | 'BOT_TOKEN_REQUIRED' }> {
  const bot = getTelegramBot();
  if (!bot) {
    return { invoiceUrl: null, mode: 'BOT_TOKEN_REQUIRED' };
  }

  try {
    // For Telegram Stars (XTR), provider_token must be empty string "" and currency "XTR"
    const invoiceUrl = await bot.api.createInvoiceLink(
      params.title.slice(0, 32),
      params.description.slice(0, 255),
      params.invoicePayload,
      '', // empty provider_token for Telegram Stars
      'XTR',
      [{ label: params.title.slice(0, 32), amount: params.amountStars }]
    );
    return { invoiceUrl, mode: 'LIVE_BOT_API' };
  } catch (error) {
    console.error('createInvoiceLink error:', error);
    return { invoiceUrl: null, mode: 'BOT_TOKEN_REQUIRED' };
  }
}

/**
 * Calls Telegram Bot API refundStarPayment when TELEGRAM_BOT_TOKEN is configured
 * and user has a valid Telegram ID.
 */
export async function executeTelegramStarRefundApi(params: {
  buyerUserId: number;
  telegramPaymentChargeId: string;
}): Promise<{ apiCalled: boolean }> {
  const bot = getTelegramBot();
  if (!bot) {
    return { apiCalled: false };
  }

  try {
    const buyerRows = await db
      .select()
      .from(users)
      .where(eq(users.id, params.buyerUserId))
      .limit(1);
    const tgId = buyerRows[0]?.telegramId;
    if (!tgId || !/^\d+$/.test(tgId)) {
      return { apiCalled: false };
    }

    await bot.api.refundStarPayment(Number(tgId), params.telegramPaymentChargeId);
    return { apiCalled: true };
  } catch (error) {
    console.error('refundStarPayment Bot API error:', error);
    return { apiCalled: false };
  }
}
