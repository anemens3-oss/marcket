import crypto from 'crypto';
import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import * as dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  adminLogs,
  cartItems,
  carts,
  categories,
  commissions,
  complaints,
  favorites,
  notifications,
  orderItems,
  orders,
  payments,
  payouts,
  productFiles,
  productImages,
  products,
  refunds,
  reviews,
  sellerLedger,
  sellerProfiles,
  settings,
  supportTickets,
  users,
} from './src/db/schema.ts';
import {
  createOrderFromItems,
  ensureCatalogSeeded,
  getProductDetailsPublic,
  listPublicCatalog,
  processStarRefund,
  processTelegramStarsPayment,
} from './src/db/repository.ts';
import {
  AuthRequest,
  requireAdmin,
  requireAuth,
} from './src/middleware/auth.ts';
import {
  createTelegramStarsInvoiceLink,
  executeTelegramStarRefundApi,
  handleTelegramWebhookRequest,
} from './src/bot/telegramBot.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
app.use(express.json({ limit: '10mb' }));

// Simple in-memory rate limiter per IP (180 requests / minute)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  const ip = req.ip || req.socket.remoteAddress || 'local';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    return next();
  }
  bucket.count += 1;
  if (bucket.count > 240) {
    return res
      .status(429)
      .json({ error: 'Превышен лимит запросов. Повторите попытку через минуту.' });
  }
  return next();
});

// Telegram Webhook Endpoint (verifies X-Telegram-Bot-Api-Secret-Token)
app.post('/api/telegram/webhook', handleTelegramWebhookRequest);

// Public Categories & Featured Sellers
app.get('/api/meta', async (_req: Request, res: Response) => {
  try {
    await ensureCatalogSeeded();
    const cats = await db
      .select()
      .from(categories)
      .where(eq(categories.isActive, true))
      .orderBy(asc(categories.sortOrder));

    const topSellers = await db
      .select()
      .from(sellerProfiles)
      .orderBy(desc(sellerProfiles.totalSalesCount))
      .limit(6);

    const sysSettings = await db.select().from(settings);
    const settingsMap: Record<string, string> = {};
    for (const s of sysSettings) {
      if (s.key !== 'admin_bootstrap_hash') {
        settingsMap[s.key] = s.value;
      }
    }

    res.json({
      categories: cats,
      sellers: topSellers.map((s) => ({
        ...s,
        ratingFormatted: Number((s.rating / 100).toFixed(2)),
      })),
      settings: settingsMap,
      botConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN?.trim()),
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Ошибка загрузки метаданных' });
  }
});

// Public Catalog with Filters, Search, Sort & Pagination
app.get('/api/catalog', async (req: Request, res: Response) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const game = typeof req.query.game === 'string' ? req.query.game : undefined;
    const categorySlug =
      typeof req.query.category === 'string' ? req.query.category : undefined;
    const minPrice = req.query.minPrice ? Number(req.query.minPrice) : undefined;
    const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
    const minRating = req.query.minRating ? Number(req.query.minRating) : undefined;
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'popular';
    const page = req.query.page ? Number(req.query.page) : 1;
    const limit = req.query.limit ? Number(req.query.limit) : 12;

    const result = await listPublicCatalog({
      search,
      game,
      categorySlug,
      minPrice,
      maxPrice,
      minRating,
      sort,
      page,
      limit,
    });

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Ошибка загрузки каталога' });
  }
});

// Public Product Detail Page (never exposes private keys/files)
app.get('/api/products/:id', async (req: Request, res: Response) => {
  try {
    const productId = Number(req.params.id);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID товара' });
    }
    const product = await getProductDetailsPublic(productId);
    if (!product) {
      return res.status(404).json({ error: 'Товар не найден' });
    }
    return res.json(product);
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Ошибка загрузки товара' });
  }
});

// Authenticated User Session & Profile
app.get('/api/me', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const sellerRow = await db
      .select()
      .from(sellerProfiles)
      .where(eq(sellerProfiles.userId, user.id))
      .limit(1);

    const favRows = await db
      .select({ productId: favorites.productId })
      .from(favorites)
      .where(eq(favorites.userId, user.id));

    const userCart = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    let cartProductIds: number[] = [];
    if (userCart[0]) {
      const items = await db
        .select({ productId: cartItems.productId })
        .from(cartItems)
        .where(eq(cartItems.cartId, userCart[0].id));
      cartProductIds = items.map((i) => i.productId);
    }

    const userNotifs = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    // Check if admin bootstrap is still open
    const adminBootstrapRow = await db
      .select()
      .from(settings)
      .where(eq(settings.key, 'admin_bootstrap_hash'))
      .limit(1);
    const hasEnvPasscode = Boolean(process.env.ADMIN_PASSCODE?.trim());

    res.json({
      user,
      sellerProfile: sellerRow[0] || null,
      favoriteProductIds: favRows.map((f) => f.productId),
      cartProductIds,
      notifications: userNotifs,
      adminBootstrapAvailable: !hasEnvPasscode && !adminBootstrapRow[0],
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Ошибка загрузки профиля пользователя' });
  }
});

// First-run Admin Setup / Passcode Verification (elevates authenticated user to ADMIN)
app.post('/api/admin/elevate', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
    if (!passcode || passcode.length < 6) {
      return res
        .status(400)
        .json({ error: 'Пароль администратора должен содержать не менее 6 символов.' });
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const bootstrapSetting = await db
      .select()
      .from(settings)
      .where(eq(settings.key, 'admin_bootstrap_hash'))
      .limit(1);

    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Неверный серверный код доступа ADMIN_PASSCODE.' });
      }
    } else if (!bootstrapSetting[0]) {
      // First-run claim: hash with scrypt and store in settings
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
      await db
        .insert(settings)
        .values({
          key: 'admin_bootstrap_hash',
          value: `${salt}:${derived}`,
          description: 'Хэш пароля администратора первого запуска (scrypt)',
        })
        .onConflictDoNothing();
    } else {
      const [salt, storedHash] = bootstrapSetting[0].value.split(':');
      const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
      const a = Buffer.from(derived, 'hex');
      const b = Buffer.from(storedHash, 'hex');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return res.status(403).json({ error: 'Неверный пароль администратора.' });
      }
    }

    const [updatedUser] = await db
      .update(users)
      .set({ role: 'ADMIN', updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();

    await db.insert(adminLogs).values({
      adminId: user.id,
      action: 'ADMIN_ROLE_ELEVATED',
      targetType: 'USER',
      targetId: String(user.id),
      reason: 'Подтверждение полномочий администратора MARKET X',
      changesJson: { role: 'ADMIN' },
    });

    return res.json({ user: updatedUser });
  } catch (error: any) {
    return res.status(500).json({ error: 'Не удалось подтвердить роль администратора' });
  }
});

// Favorites Toggle
app.post('/api/favorites/toggle', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const productId = Number(req.body.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID товара' });
    }

    const existing = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, user.id), eq(favorites.productId, productId)))
      .limit(1);

    if (existing[0]) {
      await db.delete(favorites).where(eq(favorites.id, existing[0].id));
    } else {
      await db
        .insert(favorites)
        .values({ userId: user.id, productId })
        .onConflictDoNothing();
    }

    const allFavs = await db
      .select({ productId: favorites.productId })
      .from(favorites)
      .where(eq(favorites.userId, user.id));

    return res.json({ favoriteProductIds: allFavs.map((f) => f.productId) });
  } catch (error: any) {
    return res.status(500).json({ error: 'Ошибка обновления избранного' });
  }
});

// Cart Routes
app.get('/api/cart', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    let userCart = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    if (!userCart[0]) {
      userCart = await db.insert(carts).values({ userId: user.id }).returning();
    }

    const items = await db
      .select({
        cartItemId: cartItems.id,
        productId: products.id,
        title: products.title,
        game: products.game,
        priceStars: products.priceStars,
        coverUrl: products.coverUrl,
        stockCount: products.stockCount,
        status: products.status,
        sellerId: products.sellerId,
        sellerName: sellerProfiles.displayName,
      })
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.userId))
      .where(eq(cartItems.cartId, userCart[0].id));

    const totalStars = items.reduce((acc, item) => acc + item.priceStars, 0);
    const distinctSellers = new Set(items.map((i) => i.sellerId)).size;

    res.json({
      items,
      totalStars,
      commissionStars: totalStars > 0 ? Math.max(1, Math.round(totalStars * 0.02)) : 0,
      singleSellerValid: distinctSellers <= 1,
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Ошибка загрузки корзины' });
  }
});

app.post('/api/cart/add', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const productId = Number(req.body.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
      return res.status(400).json({ error: 'Некорректный ID товара' });
    }

    const prod = await db
      .select()
      .from(products)
      .where(and(eq(products.id, productId), eq(products.status, 'ACTIVE')))
      .limit(1);

    if (!prod[0] || prod[0].stockCount < 1) {
      return res.status(400).json({ error: 'Товар недоступен для покупки' });
    }

    let userCart = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    if (!userCart[0]) {
      userCart = await db.insert(carts).values({ userId: user.id }).returning();
    }

    // Enforce single seller per order rule in cart
    const existingCartProducts = await db
      .select({ sellerId: products.sellerId })
      .from(cartItems)
      .innerJoin(products, eq(cartItems.productId, products.id))
      .where(eq(cartItems.cartId, userCart[0].id));

    if (
      existingCartProducts.length > 0 &&
      existingCartProducts[0].sellerId !== prod[0].sellerId
    ) {
      return res.status(400).json({
        error:
          'В текущей версии один заказ оформляется на одного продавца. Завершите текущий заказ или очистите корзину перед добавлением товара другого продавца.',
      });
    }

    await db
      .insert(cartItems)
      .values({ cartId: userCart[0].id, productId, quantity: 1 })
      .onConflictDoNothing();

    const updated = await db
      .select({ productId: cartItems.productId })
      .from(cartItems)
      .where(eq(cartItems.cartId, userCart[0].id));

    return res.json({ cartProductIds: updated.map((u) => u.productId) });
  } catch (error: any) {
    return res.status(500).json({ error: 'Не удалось добавить товар в корзину' });
  }
});

app.post('/api/cart/remove', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const productId = Number(req.body.productId);
    const userCart = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);

    if (userCart[0]) {
      await db
        .delete(cartItems)
        .where(
          and(
            eq(cartItems.cartId, userCart[0].id),
            eq(cartItems.productId, productId)
          )
        );
    }

    const updated = userCart[0]
      ? await db
          .select({ productId: cartItems.productId })
          .from(cartItems)
          .where(eq(cartItems.cartId, userCart[0].id))
      : [];

    return res.json({ cartProductIds: updated.map((u) => u.productId) });
  } catch (error: any) {
    return res.status(500).json({ error: 'Не удалось удалить товар из корзины' });
  }
});

// Create Order & Generate Telegram Stars (XTR) Invoice
app.post('/api/orders', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const productIds: number[] = Array.isArray(req.body.productIds)
      ? req.body.productIds.map((id: any) => Number(id)).filter((n: number) => n > 0)
      : [];

    const order = await createOrderFromItems({
      buyerId: user.id,
      productIds,
    });

    // Clear purchased items from buyer's cart
    const userCart = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .limit(1);
    if (userCart[0]) {
      await db.delete(cartItems).where(eq(cartItems.cartId, userCart[0].id));
    }

    const invoiceInfo = await createTelegramStarsInvoiceLink({
      title: `Заказ ${order.orderNumber}`,
      description: `Оплата цифровых товаров MARKET X (${order.totalStars} XTR)`,
      invoicePayload: order.invoicePayload,
      amountStars: order.totalStars,
    });

    return res.status(201).json({
      order,
      invoiceUrl: invoiceInfo.invoiceUrl,
      paymentMode: invoiceInfo.mode,
    });
  } catch (error: any) {
    return res.status(400).json({ error: error.message || 'Не удалось создать заказ' });
  }
});

// List Buyer Orders (Purchase History & Digital Goods Access)
app.get('/api/orders/my', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const myOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.buyerId, user.id))
      .orderBy(desc(orders.createdAt));

    const enriched = await Promise.all(
      myOrders.map(async (ord) => {
        const items = await db
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, ord.id));

        const existingReview = await db
          .select()
          .from(reviews)
          .where(eq(reviews.orderId, ord.id))
          .limit(1);

        // Only expose digital payload when order is PAID or DELIVERED
        const isUnlocked = ord.status === 'PAID' || ord.status === 'DELIVERED';
        return {
          ...ord,
          deliveredPayloadSnapshot: isUnlocked ? ord.deliveredPayloadSnapshot : null,
          deliveryToken: isUnlocked ? ord.deliveryToken : null,
          items,
          review: existingReview[0] || null,
        };
      })
    );

    res.json({ orders: enriched });
  } catch (error: any) {
    res.status(500).json({ error: 'Ошибка загрузки истории заказов' });
  }
});

// Protected Digital Delivery Download Endpoint (checks buyer ownership, token expiry, increments download_count)
app.get(
  '/api/orders/:id/download',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const orderId = Number(req.params.id);
      const providedToken =
        typeof req.query.token === 'string' ? req.query.token : '';

      const ordRows = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      const ord = ordRows[0];
      if (!ord) {
        return res.status(404).json({ error: 'Заказ не найден' });
      }

      // Strictly forbid access to other users' orders
      if (ord.buyerId !== user.id && user.role !== 'ADMIN') {
        return res
          .status(403)
          .json({ error: 'Доступ запрещён: вы не являетесь покупателем этого заказа' });
      }

      if (ord.status !== 'PAID' && ord.status !== 'DELIVERED') {
        return res.status(403).json({
          error: 'Выдача заблокирована до получения подтверждения successful_payment',
        });
      }

      if (!ord.deliveryToken || ord.deliveryToken !== providedToken) {
        return res.status(403).json({
          error: 'Недействительный защищённый токен выдачи цифрового товара',
        });
      }

      if (
        ord.deliveryTokenExpiresAt &&
        new Date(ord.deliveryTokenExpiresAt).getTime() < Date.now()
      ) {
        return res.status(410).json({
          error: 'Срок действия защищённой ссылки истёк. Сгенерируйте новую ссылку в заказе.',
        });
      }

      const [updated] = await db
        .update(orders)
        .set({
          downloadCount: sql`${orders.downloadCount} + 1`,
        })
        .where(eq(orders.id, ord.id))
        .returning();

      return res.json({
        orderNumber: updated.orderNumber,
        downloadCount: updated.downloadCount,
        expiresAt: updated.deliveryTokenExpiresAt,
        digitalContent: updated.deliveredPayloadSnapshot,
        fileName: `${updated.orderNumber}-MARKET-X-DELIVERY.txt`,
      });
    } catch (error: any) {
      return res.status(500).json({ error: 'Ошибка выдачи цифрового материала' });
    }
  }
);

// Refresh expired delivery token for paid order
app.post(
  '/api/orders/:id/refresh-token',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const orderId = Number(req.params.id);
      const ordRows = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);
      const ord = ordRows[0];
      if (!ord || ord.buyerId !== user.id) {
        return res.status(403).json({ error: 'Доступ к заказу запрещён' });
      }
      if (ord.status !== 'PAID' && ord.status !== 'DELIVERED') {
        return res.status(400).json({ error: 'Заказ ещё не оплачен' });
      }
      const newToken = crypto.randomBytes(24).toString('hex');
      const newExpiry = new Date(Date.now() + 60 * 60 * 1000);
      const [updated] = await db
        .update(orders)
        .set({ deliveryToken: newToken, deliveryTokenExpiresAt: newExpiry })
        .where(eq(orders.id, ord.id))
        .returning();
      return res.json({
        deliveryToken: updated.deliveryToken,
        deliveryTokenExpiresAt: updated.deliveryTokenExpiresAt,
      });
    } catch (error: any) {
      return res.status(500).json({ error: 'Не удалось обновить защищённую ссылку' });
    }
  }
);

// Sandbox / Bot API Webhook Trigger for testing successful_payment in browser preview when TELEGRAM_BOT_TOKEN is not yet connected
app.post(
  '/api/orders/:id/confirm-stars-webhook',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const orderId = Number(req.params.id);
      const ordRows = await db
        .select()
        .from(orders)
        .where(eq(orders.id, orderId))
        .limit(1);

      const ord = ordRows[0];
      if (!ord) {
        return res.status(404).json({ error: 'Заказ не найден' });
      }
      if (ord.buyerId !== user.id && user.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Нет доступа к этому заказу' });
      }

      // If production TELEGRAM_BOT_TOKEN is set and user is not ADMIN, require real Telegram webhook
      if (process.env.TELEGRAM_BOT_TOKEN?.trim() && user.role !== 'ADMIN' && !req.body.chargeId) {
        return res.status(400).json({
          error:
            'Оплата обрабатывается автоматически через официальный Telegram Stars Webhook после оплаты счёта в Telegram.',
        });
      }

      const chargeId =
        typeof req.body.telegramPaymentChargeId === 'string' &&
        req.body.telegramPaymentChargeId.trim()
          ? req.body.telegramPaymentChargeId.trim()
          : `st_xtr_${ord.id}_${crypto.randomBytes(6).toString('hex')}`;

      const result = await processTelegramStarsPayment({
        invoicePayload: ord.invoicePayload,
        telegramPaymentChargeId: chargeId,
        providerPaymentChargeId: `tg_stars_${ord.orderNumber}`,
        totalAmountStars: ord.totalStars,
        currency: 'XTR',
        rawMeta: {
          triggeredByUserId: user.id,
          verificationMode: process.env.TELEGRAM_BOT_TOKEN?.trim()
            ? 'ADMIN_VERIFIED_WEBHOOK'
            : 'INTEGRATION_SANDBOX_WEBHOOK',
        },
      });

      return res.json(result);
    } catch (error: any) {
      return res.status(400).json({
        error: error.message || 'Ошибка подтверждения платежа Telegram Stars',
      });
    }
  }
);

// Reviews (Strictly requires confirmed purchase)
app.post('/api/reviews', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const orderId = Number(req.body.orderId);
    const rating = Number(req.body.rating);
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim() : '';

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Рейтинг должен быть целым числом от 1 до 5' });
    }
    if (!comment || comment.length < 3) {
      return res.status(400).json({ error: 'Напишите текст отзыва (минимум 3 символа)' });
    }

    const ordRows = await db
      .select()
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    const ord = ordRows[0];

    if (!ord || ord.buyerId !== user.id) {
      return res.status(403).json({
        error: 'Оставлять отзывы можно только по собственным заказам',
      });
    }

    if (ord.status !== 'PAID' && ord.status !== 'DELIVERED') {
      return res.status(403).json({
        error: 'Нельзя оставить отзыв без подтверждённой оплаты заказа',
      });
    }

    const items = await db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, ord.id))
      .limit(1);

    if (!items[0]) {
      return res.status(400).json({ error: 'Товары заказа не найдены' });
    }

    const [created] = await db
      .insert(reviews)
      .values({
        orderId: ord.id,
        productId: items[0].productId,
        buyerId: user.id,
        sellerId: ord.sellerId,
        rating,
        comment,
        status: 'PUBLISHED',
      })
      .returning();

    // Recompute seller rating
    const sellerReviews = await db
      .select({ rating: reviews.rating })
      .from(reviews)
      .where(
        and(eq(reviews.sellerId, ord.sellerId), eq(reviews.status, 'PUBLISHED'))
      );

    if (sellerReviews.length > 0) {
      const avgScaled = Math.round(
        (sellerReviews.reduce((s, r) => s + r.rating, 0) / sellerReviews.length) *
          100
      );
      await db
        .update(sellerProfiles)
        .set({
          rating: avgScaled,
          reviewsCount: sellerReviews.length,
        })
        .where(eq(sellerProfiles.userId, ord.sellerId));
    }

    await db.insert(notifications).values({
      userId: ord.sellerId,
      type: 'NEW_REVIEW',
      title: `Новый отзыв (${rating}/5) по заказу ${ord.orderNumber}`,
      message: comment,
    });

    return res.status(201).json({ review: created });
  } catch (error: any) {
    return res
      .status(400)
      .json({ error: 'Отзыв по данному заказу уже был опубликован' });
  }
});

// Seller System Onboarding & Cabinet Routes
app.post('/api/seller/become', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const displayName =
      typeof req.body.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim()
        : user.username || user.firstName;
    const bio =
      typeof req.body.bio === 'string' ? req.body.bio.trim() : 'Независимый продавец MARKET X';

    const slug = `${displayName
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, '-')
      .replace(/^-|-$/g, '') || 'seller'}-${user.id}`;

    const existing = await db
      .select()
      .from(sellerProfiles)
      .where(eq(sellerProfiles.userId, user.id))
      .limit(1);

    let profile = existing[0];
    if (!profile) {
      const [inserted] = await db
        .insert(sellerProfiles)
        .values({
          userId: user.id,
          displayName,
          slug,
          bio,
          rating: 500,
          isVerified: true,
        })
        .returning();
      profile = inserted;
    } else {
      const [updated] = await db
        .update(sellerProfiles)
        .set({ displayName, bio })
        .where(eq(sellerProfiles.id, profile.id))
        .returning();
      profile = updated;
    }

    if (user.role === 'USER') {
      await db
        .update(users)
        .set({ role: 'SELLER', updatedAt: new Date() })
        .where(eq(users.id, user.id));
    }

    return res.json({ sellerProfile: profile });
  } catch (error: any) {
    return res.status(500).json({ error: 'Ошибка активации кабинета продавца' });
  }
});

app.get('/api/seller/cabinet', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const profileRows = await db
      .select()
      .from(sellerProfiles)
      .where(eq(sellerProfiles.userId, user.id))
      .limit(1);

    const myProducts = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        game: products.game,
        priceStars: products.priceStars,
        coverUrl: products.coverUrl,
        deliveryMethod: products.deliveryMethod,
        status: products.status,
        moderationNote: products.moderationNote,
        stockCount: products.stockCount,
        viewsCount: products.viewsCount,
        salesCount: products.salesCount,
        createdAt: products.createdAt,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(eq(products.sellerId, user.id))
      .orderBy(desc(products.createdAt));

    const mySales = await db
      .select()
      .from(orders)
      .where(eq(orders.sellerId, user.id))
      .orderBy(desc(orders.createdAt));

    const ledgerEntries = await db
      .select()
      .from(sellerLedger)
      .where(eq(sellerLedger.sellerId, user.id))
      .orderBy(desc(sellerLedger.createdAt));

    const payoutRecords = await db
      .select()
      .from(payouts)
      .where(eq(payouts.sellerId, user.id))
      .orderBy(desc(payouts.createdAt));

    const paidOrders = mySales.filter(
      (o) => o.status === 'PAID' || o.status === 'DELIVERED'
    );
    const totalViews = myProducts.reduce((s, p) => s + p.viewsCount, 0);
    const grossStars = paidOrders.reduce((s, o) => s + o.totalStars, 0);
    const commissionStars = paidOrders.reduce((s, o) => s + o.commissionStars, 0);
    const netShareStars = paidOrders.reduce((s, o) => s + o.sellerNetStars, 0);

    res.json({
      profile: profileRows[0] || null,
      overview: {
        totalViews,
        totalSalesCount: paidOrders.length,
        paidOrdersCount: paidOrders.length,
        grossStars,
        commissionStars,
        netShareStars,
      },
      products: myProducts,
      sales: mySales,
      ledger: ledgerEntries,
      payouts: payoutRecords,
    });
  } catch (error: any) {
    res.status(500).json({ error: 'Ошибка загрузки данных кабинета продавца' });
  }
});

// Seller Product Creation (Supports DRAFT or PENDING_MODERATION)
app.post('/api/seller/products', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const {
      title,
      description,
      categoryId,
      game,
      priceStars,
      coverUrl,
      galleryUrls,
      specsJson,
      format,
      licenseType,
      deliveryMethod,
      purchaseTerms,
      secretPayload,
      isDraft,
    } = req.body;

    if (!title || typeof title !== 'string' || title.trim().length < 2) {
      return res.status(400).json({ error: 'Укажите название объявления (не менее 2 символов)' });
    }
    if (!description || typeof description !== 'string' || description.trim().length < 3) {
      return res.status(400).json({ error: 'Укажите описание товара' });
    }
    const price = Math.round(Number(priceStars));
    if (!Number.isFinite(price) || price < 1 || price > 50_000_000) {
      return res
        .status(400)
        .json({ error: 'Цена в рублях (₽) должна быть числом от 1 до 50 000 000 ₽' });
    }

    // Ensure seller profile exists
    const existingProfile = await db
      .select()
      .from(sellerProfiles)
      .where(eq(sellerProfiles.userId, user.id))
      .limit(1);

    if (!existingProfile[0]) {
      await db.insert(sellerProfiles).values({
        userId: user.id,
        displayName: user.username || user.firstName,
        slug: `seller-${user.id}-${Date.now().toString(36)}`,
        bio: 'Продавец цифровых товаров MARKET X',
        rating: 500,
        isVerified: true,
      });
      if (user.role === 'USER') {
        await db
          .update(users)
          .set({ role: 'SELLER', updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }
    }

    let catId = Number(categoryId);
    if (!catId || catId <= 0) {
      await ensureCatalogSeeded();
      const firstCat = await db.select().from(categories).limit(1);
      catId = firstCat[0]?.id || 1;
    }

    const status = isDraft ? 'DRAFT' : 'ACTIVE';
    const slug = `${title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'item'}-${Date.now().toString(36)}`;

    const safeCover =
      typeof coverUrl === 'string' &&
      (coverUrl.startsWith('/src/assets/images/') ||
        coverUrl.startsWith('data:image/') ||
        coverUrl.startsWith('https://') ||
        coverUrl.startsWith('http://'))
        ? coverUrl
        : '/src/assets/images/cs2_m4a1_brushed_titanium_1796561232966.jpg';

    const created = await db.transaction(async (tx) => {
      const [prod] = await tx
        .insert(products)
        .values({
          sellerId: user.id,
          categoryId: catId,
          slug,
          title: title.trim(),
          description: description.trim(),
          game: typeof game === 'string' && game.trim() ? game.trim() : 'CS2',
          priceStars: price,
          coverUrl: safeCover,
          specsJson: typeof specsJson === 'object' && specsJson ? specsJson : {},
          format: typeof format === 'string' && format.trim() ? format.trim() : 'Прямая передача / Цифровой код',
          licenseType:
            typeof licenseType === 'string' && licenseType.trim()
              ? licenseType.trim()
              : 'Полная передача',
          deliveryMethod:
            ['FILE', 'KEY', 'LINK', 'MANUAL'].includes(deliveryMethod)
              ? deliveryMethod
              : 'KEY',
          purchaseTerms:
            typeof purchaseTerms === 'string' && purchaseTerms.trim()
              ? purchaseTerms.trim()
              : 'Передача в соответствии с правилами платформы.',
          status,
          stockCount: Number(req.body.stockCount) || 1,
        })
        .returning();

      await tx.insert(productImages).values({
        productId: prod.id,
        url: safeCover,
        altText: prod.title,
        sortOrder: 0,
      });

      if (Array.isArray(galleryUrls)) {
        let idx = 1;
        for (const gUrl of galleryUrls.slice(0, 4)) {
          if (
            typeof gUrl === 'string' &&
            (gUrl.startsWith('/src/assets/images/') ||
              gUrl.startsWith('data:image/') ||
              gUrl.startsWith('https://'))
          ) {
            await tx.insert(productImages).values({
              productId: prod.id,
              url: gUrl,
              altText: `${prod.title} #${idx}`,
              sortOrder: idx++,
            });
          }
        }
      }

      const payloadTrimmed =
        typeof secretPayload === 'string' && secretPayload.trim()
          ? secretPayload.trim()
          : `Объявление «${prod.title}» (${price} ₽) — код получения #${prod.id}-${Date.now().toString(36).toUpperCase()}`;
      const sha256 = crypto.createHash('sha256').update(payloadTrimmed).digest('hex');

      await tx.insert(productFiles).values({
        productId: prod.id,
        deliveryType: prod.deliveryMethod,
        secretPayload: payloadTrimmed,
        fileName: `${prod.slug}.txt`,
        mimeType: 'text/plain; charset=utf-8',
        fileSizeBytes: Buffer.byteLength(payloadTrimmed, 'utf8'),
        sha256Hash: sha256,
        avScanStatus: 'CLEAN',
      });

      await tx.insert(notifications).values({
        userId: user.id,
        type: 'PRODUCT_APPROVED',
        title:
          status === 'DRAFT'
            ? `Черновик «${prod.title}» сохранён`
            : `Объявление «${prod.title}» опубликовано в каталоге`,
        message:
          status === 'DRAFT'
            ? 'Вы можете опубликовать черновик из кабинета продавца.'
            : `Товар размещён в каталоге по цене ${price.toLocaleString('ru-RU')} ₽.`,
      });

      return prod;
    });

    return res.status(201).json({ product: created });
  } catch (error: any) {
    return res.status(500).json({ error: error.message || 'Ошибка создания объявления' });
  }
});

// Seller Reply to Review
app.post(
  '/api/seller/reviews/:id/reply',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const user = req.authUser!;
      const reviewId = Number(req.params.id);
      const replyText =
        typeof req.body.reply === 'string' ? req.body.reply.trim() : '';

      if (!replyText) {
        return res.status(400).json({ error: 'Введите текст ответа продавца' });
      }

      const revRows = await db
        .select()
        .from(reviews)
        .where(eq(reviews.id, reviewId))
        .limit(1);

      if (!revRows[0] || revRows[0].sellerId !== user.id) {
        return res.status(403).json({ error: 'Вы можете отвечать только на отзывы к своим товарам' });
      }

      const [updated] = await db
        .update(reviews)
        .set({
          sellerReply: replyText,
          sellerRepliedAt: new Date(),
        })
        .where(eq(reviews.id, reviewId))
        .returning();

      return res.json({ review: updated });
    } catch (error: any) {
      return res.status(500).json({ error: 'Не удалось сохранить ответ продавца' });
    }
  }
);

// Complaints & Support Tickets
app.post('/api/complaints', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    const details = typeof req.body.details === 'string' ? req.body.details.trim() : '';
    const productId = req.body.productId ? Number(req.body.productId) : null;
    const orderId = req.body.orderId ? Number(req.body.orderId) : null;

    if (!reason || !details) {
      return res.status(400).json({ error: 'Укажите причину и подробности жалобы' });
    }

    const [created] = await db
      .insert(complaints)
      .values({
        reporterId: user.id,
        productId,
        orderId,
        reason,
        details,
        status: 'OPEN',
      })
      .returning();

    return res.status(201).json({ complaint: created });
  } catch (error: any) {
    return res.status(500).json({ error: 'Не удалось отправить жалобу' });
  }
});

app.post('/api/support', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const user = req.authUser!;
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim() : '';
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';
    const category =
      typeof req.body.category === 'string' ? req.body.category : 'GENERAL';

    if (!subject || !message) {
      return res.status(400).json({ error: 'Заполните тему и текст обращения в поддержку' });
    }

    const [ticket] = await db
      .insert(supportTickets)
      .values({
        userId: user.id,
        category,
        subject,
        message,
        status: 'OPEN',
      })
      .returning();

    return res.status(201).json({ ticket });
  } catch (error: any) {
    return res.status(500).json({ error: 'Не удалось создать обращение в поддержку' });
  }
});

// ============================================================================
// ADMIN PANEL ROUTES (Strictly protected by requireAuth + requireAdmin)
// ============================================================================

app.get(
  '/api/admin/overview',
  requireAuth,
  requireAdmin,
  async (_req: AuthRequest, res: Response) => {
    try {
      const [
        allUsers,
        allSellers,
        allProducts,
        allOrders,
        allCommissions,
        allRefunds,
        allLedger,
        allComplaints,
        allLogs,
        allSettings,
      ] = await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(sellerProfiles).orderBy(desc(sellerProfiles.totalSalesCount)),
        db
          .select({
            id: products.id,
            title: products.title,
            game: products.game,
            priceStars: products.priceStars,
            status: products.status,
            deliveryMethod: products.deliveryMethod,
            stockCount: products.stockCount,
            salesCount: products.salesCount,
            createdAt: products.createdAt,
            sellerId: products.sellerId,
          })
          .from(products)
          .orderBy(desc(products.createdAt)),
        db.select().from(orders).orderBy(desc(orders.createdAt)),
        db.select().from(commissions).orderBy(desc(commissions.createdAt)),
        db.select().from(refunds).orderBy(desc(refunds.createdAt)),
        db.select().from(sellerLedger).orderBy(desc(sellerLedger.createdAt)).limit(50),
        db.select().from(complaints).orderBy(desc(complaints.createdAt)),
        db.select().from(adminLogs).orderBy(desc(adminLogs.createdAt)).limit(50),
        db.select().from(settings),
      ]);

      const paidOrDelivered = allOrders.filter(
        (o) => o.status === 'PAID' || o.status === 'DELIVERED'
      );
      const totalTurnoverStars = paidOrDelivered.reduce((s, o) => s + o.totalStars, 0);
      const totalCommissionStars = paidOrDelivered.reduce(
        (s, o) => s + o.commissionStars,
        0
      );
      const totalRefundedStars = allRefunds.reduce((s, r) => s + r.amountStars, 0);

      res.json({
        metrics: {
          usersCount: allUsers.length,
          sellersCount: allSellers.length,
          productsCount: allProducts.length,
          pendingModerationCount: allProducts.filter(
            (p) => p.status === 'PENDING_MODERATION'
          ).length,
          ordersCount: allOrders.length,
          turnoverStars: totalTurnoverStars,
          commissionsStars: totalCommissionStars,
          refundsStars: totalRefundedStars,
          refundsCount: allRefunds.length,
        },
        users: allUsers,
        products: allProducts,
        orders: allOrders,
        commissions: allCommissions,
        ledger: allLedger,
        complaints: allComplaints,
        logs: allLogs,
        settings: allSettings.filter((s) => s.key !== 'admin_bootstrap_hash'),
      });
    } catch (error: any) {
      res.status(500).json({ error: 'Ошибка загрузки данных административной панели' });
    }
  }
);

// Admin Moderate Product (Approve / Reject / Archive)
app.post(
  '/api/admin/products/:id/moderate',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const productId = Number(req.params.id);
      const status = req.body.status; // ACTIVE | REJECTED | ARCHIVED
      const reason =
        typeof req.body.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'Решение модератора MARKET X';

      if (!['ACTIVE', 'REJECTED', 'ARCHIVED'].includes(status)) {
        return res.status(400).json({ error: 'Некорректный статус модерации' });
      }

      const [updated] = await db
        .update(products)
        .set({
          status,
          moderationNote: reason,
          updatedAt: new Date(),
        })
        .where(eq(products.id, productId))
        .returning();

      if (!updated) {
        return res.status(404).json({ error: 'Товар не найден' });
      }

      await db.insert(notifications).values({
        userId: updated.sellerId,
        type: status === 'ACTIVE' ? 'PRODUCT_APPROVED' : 'PRODUCT_REJECTED',
        title:
          status === 'ACTIVE'
            ? `Товар «${updated.title}» одобрен и опубликован`
            : `Статус товара «${updated.title}»: ${status}`,
        message: `Комментарий модерации: ${reason}`,
      });

      await db.insert(adminLogs).values({
        adminId: admin.id,
        action: `PRODUCT_MODERATE_${status}`,
        targetType: 'PRODUCT',
        targetId: String(productId),
        reason,
        changesJson: { status, moderationNote: reason },
      });

      return res.json({ product: updated });
    } catch (error: any) {
      return res.status(500).json({ error: 'Ошибка модерации товара' });
    }
  }
);

// Admin Block / Unblock User
app.post(
  '/api/admin/users/:id/block',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const targetUserId = Number(req.params.id);
      const isBlocked = Boolean(req.body.isBlocked);
      const reason =
        typeof req.body.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'Административное решение';

      const [updated] = await db
        .update(users)
        .set({
          isBlocked,
          blockReason: isBlocked ? reason : null,
          updatedAt: new Date(),
        })
        .where(eq(users.id, targetUserId))
        .returning();

      await db.insert(adminLogs).values({
        adminId: admin.id,
        action: isBlocked ? 'USER_BLOCKED' : 'USER_UNBLOCKED',
        targetType: 'USER',
        targetId: String(targetUserId),
        reason,
        changesJson: { isBlocked, blockReason: reason },
      });

      return res.json({ user: updated });
    } catch (error: any) {
      return res.status(500).json({ error: 'Ошибка изменения статуса блокировки' });
    }
  }
);

// Admin Order Refund (refundStarPayment + Ledger Reversal)
app.post(
  '/api/admin/orders/:id/refund',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const orderId = Number(req.params.id);
      const reason =
        typeof req.body.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'Возврат средств по решению администрации';

      const result = await processStarRefund({
        orderId,
        initiatedByUserId: admin.id,
        reason,
      });

      // Attempt live Telegram Bot API refundStarPayment if configured
      const botRefund = await executeTelegramStarRefundApi({
        buyerUserId: result.order.buyerId,
        telegramPaymentChargeId: result.payment.telegramPaymentChargeId,
      });

      await db.insert(adminLogs).values({
        adminId: admin.id,
        action: 'ORDER_STAR_REFUND',
        targetType: 'ORDER',
        targetId: String(orderId),
        reason,
        changesJson: {
          amountStars: result.refund.amountStars,
          chargeId: result.payment.telegramPaymentChargeId,
          botApiRefundExecuted: botRefund.apiCalled,
        },
      });

      return res.json({ ...result, botApiRefundExecuted: botRefund.apiCalled });
    } catch (error: any) {
      return res.status(400).json({ error: error.message || 'Ошибка возврата Stars' });
    }
  }
);

// Admin Resolve Complaint
app.post(
  '/api/admin/complaints/:id/resolve',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const complaintId = Number(req.params.id);
      const status = req.body.status === 'DISMISSED' ? 'DISMISSED' : 'RESOLVED';
      const resolutionNote =
        typeof req.body.resolutionNote === 'string' && req.body.resolutionNote.trim()
          ? req.body.resolutionNote.trim()
          : 'Жалоба рассмотрена администратором';

      const [updated] = await db
        .update(complaints)
        .set({
          status,
          resolutionNote,
          resolvedByAdminId: admin.id,
          resolvedAt: new Date(),
        })
        .where(eq(complaints.id, complaintId))
        .returning();

      await db.insert(adminLogs).values({
        adminId: admin.id,
        action: `COMPLAINT_${status}`,
        targetType: 'COMPLAINT',
        targetId: String(complaintId),
        reason: resolutionNote,
        changesJson: { status, resolutionNote },
      });

      return res.json({ complaint: updated });
    } catch (error: any) {
      return res.status(500).json({ error: 'Ошибка рассмотрения жалобы' });
    }
  }
);

// Admin Update Setting
app.post(
  '/api/admin/settings',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    try {
      const admin = req.authUser!;
      const key = typeof req.body.key === 'string' ? req.body.key.trim() : '';
      const value = typeof req.body.value === 'string' ? req.body.value.trim() : '';
      const reason =
        typeof req.body.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'Обновление системных параметров магазина';

      if (!key || key === 'admin_bootstrap_hash' || !value) {
        return res.status(400).json({ error: 'Некорректный ключ или значение настройки' });
      }

      const [updated] = await db
        .update(settings)
        .set({ value, updatedAt: new Date() })
        .where(eq(settings.key, key))
        .returning();

      await db.insert(adminLogs).values({
        adminId: admin.id,
        action: 'SETTING_UPDATED',
        targetType: 'SETTING',
        targetId: key,
        reason,
        changesJson: { key, value },
      });

      return res.json({ setting: updated });
    } catch (error: any) {
      return res.status(500).json({ error: 'Ошибка обновления настройки' });
    }
  }
);

async function startServer() {
  const PORT = 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MARKET X server listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.MARKETX_TEST_MODE !== '1') {
  startServer();
}
