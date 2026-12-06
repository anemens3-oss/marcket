import crypto from 'crypto';
import { and, asc, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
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
} from './schema.ts';

const OWNER_ADMIN_EMAIL = 'anemens3@gmail.com';

export function calculatePlatformCommission(saleAmountStars: number, ratePercent = 2) {
  // Commission = sale_amount * 0.02 (minimum 1 Star when saleAmountStars > 0)
  const rawCommission = Math.max(1, Math.round((saleAmountStars * ratePercent) / 100));
  const commissionStars = Math.min(saleAmountStars, rawCommission);
  const sellerNetStars = Math.max(0, saleAmountStars - commissionStars);
  return {
    saleAmountStars,
    commissionPercent: ratePercent,
    commissionStars,
    sellerNetStars,
  };
}

export async function upsertUserByAuth(input: {
  uid: string;
  telegramId: string | null;
  username: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
}) {
  try {
    const initialRole =
      input.email && input.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()
        ? 'ADMIN'
        : 'USER';

    const result = await db
      .insert(users)
      .values({
        uid: input.uid,
        telegramId: input.telegramId,
        username: input.username,
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        role: initialRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          username: input.username ?? sql`${users.username}`,
          firstName: input.firstName,
          email: input.email ?? sql`${users.email}`,
          updatedAt: new Date(),
        },
      })
      .returning();

    const user = result[0];

    // If owner email logged in and wasn't ADMIN yet, promote
    if (
      input.email &&
      input.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase() &&
      user.role !== 'ADMIN'
    ) {
      const promoted = await db
        .update(users)
        .set({ role: 'ADMIN', updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      return promoted[0];
    }

    return user;
  } catch (error) {
    console.error('Database upsertUserByAuth failed:', error);
    throw new Error('Не удалось синхронизировать профиль пользователя.', {
      cause: error,
    });
  }
}

let isSeeding = false;

export async function ensureCatalogSeeded() {
  if (isSeeding) return;
  try {
    const existingCats = await db.select().from(categories).limit(1);
    if (existingCats.length > 0) {
      return;
    }
    isSeeding = true;

    // 1. Default Settings
    await db
      .insert(settings)
      .values([
        {
          key: 'commission_percent',
          value: '2',
          description: 'Комиссия площадки MARKET X (%)',
        },
        {
          key: 'moderation_mode',
          value: 'AUTO_PUBLISH',
          description: 'Мгновенная публикация объявлений в каталог (AUTO_PUBLISH | STRICT)',
        },
        {
          key: 'marketplace_status',
          value: 'ACTIVE',
          description: 'Статус работы витрины MARKET X (расчёты в рублях ₽)',
        },
        {
          key: 'delivery_link_ttl_minutes',
          value: '60',
          description: 'Время действия защищённой ссылки на скачивание цифрового товара (мин)',
        },
      ])
      .onConflictDoNothing();

    // 2. Seed Categories only (No products on first entry!)
    await db
      .insert(categories)
      .values([
        {
          slug: 'cs2-skins',
          name: 'CS2 Skins',
          game: 'CS2',
          description: 'Лимитированные скины оружия, ножи и перчатки Counter-Strike 2',
          sortOrder: 1,
        },
        {
          slug: 'dota2-items',
          name: 'Dota 2 Items',
          game: 'Dota 2',
          description: 'Арканы, Immortal-артефакты и коллекционные сеты Dota 2',
          sortOrder: 2,
        },
        {
          slug: 'game-items',
          name: 'Игровые предметы',
          game: 'Rust',
          description: 'Внутриигровые предметы, скины и экипировка с прямой передачей',
          sortOrder: 3,
        },
        {
          slug: 'digital-goods',
          name: 'Цифровые товары',
          game: 'Digital',
          description: 'Лицензионные ключи активации, подписки и цифровые пропуска',
          sortOrder: 4,
        },
        {
          slug: 'game-dlc',
          name: 'Игровые дополнения',
          game: 'DLC',
          description: 'Официальные расширения, боевые пропуска и DLC-пакеты',
          sortOrder: 5,
        },
      ])
      .onConflictDoNothing();
  } catch (error) {
    console.error('Seed check error:', error);
  } finally {
    isSeeding = false;
  }
}

export async function listPublicCatalog(params: {
  search?: string;
  game?: string;
  categorySlug?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: string;
  page?: number;
  limit?: number;
}) {
  try {
    await ensureCatalogSeeded();

    const page = Math.max(1, params.page || 1);
    const limit = Math.min(48, Math.max(1, params.limit || 12));
    const offset = (page - 1) * limit;

    const conditions = [eq(products.status, 'ACTIVE')];

    if (params.game && params.game !== 'ALL') {
      conditions.push(eq(products.game, params.game));
    }

    if (params.search && params.search.trim()) {
      const q = `%${params.search.trim()}%`;
      conditions.push(
        or(ilike(products.title, q), ilike(products.description, q))!
      );
    }

    if (typeof params.minPrice === 'number' && Number.isFinite(params.minPrice)) {
      conditions.push(gte(products.priceStars, params.minPrice));
    }

    if (typeof params.maxPrice === 'number' && Number.isFinite(params.maxPrice)) {
      conditions.push(lte(products.priceStars, params.maxPrice));
    }

    if (params.categorySlug && params.categorySlug !== 'ALL') {
      const cat = await db
        .select()
        .from(categories)
        .where(eq(categories.slug, params.categorySlug))
        .limit(1);
      if (cat[0]) {
        conditions.push(eq(products.categoryId, cat[0].id));
      }
    }

    if (typeof params.minRating === 'number' && params.minRating > 0) {
      const minRatingScaled = Math.round(params.minRating * 100);
      conditions.push(gte(sellerProfiles.rating, minRatingScaled));
    }

    let orderByClause = desc(products.salesCount);
    if (params.sort === 'new') {
      orderByClause = desc(products.createdAt);
    } else if (params.sort === 'price_asc') {
      orderByClause = asc(products.priceStars);
    } else if (params.sort === 'price_desc') {
      orderByClause = desc(products.priceStars);
    }

    const rows = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        description: products.description,
        game: products.game,
        priceStars: products.priceStars,
        coverUrl: products.coverUrl,
        specsJson: products.specsJson,
        format: products.format,
        licenseType: products.licenseType,
        deliveryMethod: products.deliveryMethod,
        stockCount: products.stockCount,
        viewsCount: products.viewsCount,
        salesCount: products.salesCount,
        isFeatured: products.isFeatured,
        createdAt: products.createdAt,
        categoryName: categories.name,
        categorySlug: categories.slug,
        sellerId: users.id,
        sellerName: sellerProfiles.displayName,
        sellerRating: sellerProfiles.rating,
        sellerReviewsCount: sellerProfiles.reviewsCount,
        sellerVerified: sellerProfiles.isVerified,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(users, eq(products.sellerId, users.id))
      .leftJoin(sellerProfiles, eq(users.id, sellerProfiles.userId))
      .where(and(...conditions))
      .orderBy(orderByClause)
      .limit(limit)
      .offset(offset);

    const countResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(users, eq(products.sellerId, users.id))
      .leftJoin(sellerProfiles, eq(users.id, sellerProfiles.userId))
      .where(and(...conditions));

    const total = countResult[0]?.count ?? 0;

    return {
      items: rows.map((r) => ({
        ...r,
        sellerName: r.sellerName || 'Продавец MARKET X',
        sellerRating: r.sellerRating ? Number((r.sellerRating / 100).toFixed(2)) : 5.0,
        sellerReviewsCount: r.sellerReviewsCount ?? 0,
        sellerVerified: Boolean(r.sellerVerified),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  } catch (error) {
    console.error('listPublicCatalog failed:', error);
    throw new Error('Ошибка загрузки каталога товаров.', { cause: error });
  }
}

export async function getProductDetailsPublic(productId: number) {
  try {
    // Increment view counter
    await db
      .update(products)
      .set({ viewsCount: sql`${products.viewsCount} + 1` })
      .where(eq(products.id, productId));

    const rows = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        description: products.description,
        game: products.game,
        priceStars: products.priceStars,
        coverUrl: products.coverUrl,
        specsJson: products.specsJson,
        format: products.format,
        licenseType: products.licenseType,
        deliveryMethod: products.deliveryMethod,
        transferTerms: products.transferTerms,
        purchaseTerms: products.purchaseTerms,
        status: products.status,
        stockCount: products.stockCount,
        viewsCount: products.viewsCount,
        salesCount: products.salesCount,
        createdAt: products.createdAt,
        categoryId: categories.id,
        categoryName: categories.name,
        categorySlug: categories.slug,
        sellerId: users.id,
        sellerName: sellerProfiles.displayName,
        sellerBio: sellerProfiles.bio,
        sellerRating: sellerProfiles.rating,
        sellerReviewsCount: sellerProfiles.reviewsCount,
        sellerSalesCount: sellerProfiles.totalSalesCount,
        sellerVerified: sellerProfiles.isVerified,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .innerJoin(users, eq(products.sellerId, users.id))
      .leftJoin(sellerProfiles, eq(users.id, sellerProfiles.userId))
      .where(eq(products.id, productId))
      .limit(1);

    if (!rows[0]) {
      return null;
    }

    const p = rows[0];
    const gallery = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.sortOrder));

    const productReviews = await db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        sellerReply: reviews.sellerReply,
        sellerRepliedAt: reviews.sellerRepliedAt,
        createdAt: reviews.createdAt,
        buyerName: users.firstName,
      })
      .from(reviews)
      .innerJoin(users, eq(reviews.buyerId, users.id))
      .where(
        and(eq(reviews.productId, productId), eq(reviews.status, 'PUBLISHED'))
      )
      .orderBy(desc(reviews.createdAt))
      .limit(20);

    const similar = await db
      .select({
        id: products.id,
        slug: products.slug,
        title: products.title,
        game: products.game,
        priceStars: products.priceStars,
        coverUrl: products.coverUrl,
      })
      .from(products)
      .where(
        and(
          eq(products.status, 'ACTIVE'),
          eq(products.game, p.game),
          sql`${products.id} != ${productId}`
        )
      )
      .limit(3);

    // Note: productFiles / secretPayload is STRICTLY omitted from public product details!
    return {
      ...p,
      sellerName: p.sellerName || 'Продавец MARKET X',
      sellerRating: p.sellerRating ? Number((p.sellerRating / 100).toFixed(2)) : 5.0,
      gallery: gallery.length > 0 ? gallery : [{ id: 0, productId, url: p.coverUrl, altText: p.title, sortOrder: 0 }],
      reviews: productReviews,
      similarProducts: similar,
    };
  } catch (error) {
    console.error('getProductDetailsPublic failed:', error);
    throw new Error('Не удалось загрузить карточку товара.', { cause: error });
  }
}

export async function createOrderFromItems(params: {
  buyerId: number;
  productIds: number[];
}) {
  try {
    if (!params.productIds.length) {
      throw new Error('Список товаров для заказа пуст.');
    }

    const selectedProducts = await db
      .select()
      .from(products)
      .where(
        and(
          eq(products.status, 'ACTIVE'),
          sql`${products.id} IN (${sql.join(
            params.productIds.map((id) => sql`${id}`),
            sql`, `
          )})`
        )
      );

    if (selectedProducts.length !== params.productIds.length) {
      throw new Error('Один или несколько товаров недоступны или сняты с публикации.');
    }

    // Rule from section 11: "На первой версии один заказ должен относиться к одному продавцу."
    const distinctSellers = new Set(selectedProducts.map((p) => p.sellerId));
    if (distinctSellers.size > 1) {
      throw new Error(
        'В текущей версии один заказ оформляется на товары одного продавца. Пожалуйста, оформите товары разных продавцов отдельными заказами.'
      );
    }

    for (const p of selectedProducts) {
      if (p.stockCount < 1) {
        throw new Error(`Товар «${p.title}» временно закончился на складе.`);
      }
    }

    const sellerId = selectedProducts[0].sellerId;
    const totalStars = selectedProducts.reduce((sum, p) => sum + p.priceStars, 0);
    const { commissionPercent, commissionStars, sellerNetStars } =
      calculatePlatformCommission(totalStars, 2);

    const uniqueSuffix = crypto.randomBytes(6).toString('hex').toUpperCase();
    const orderNumber = `MX-${Date.now().toString(36).toUpperCase()}-${uniqueSuffix.slice(0, 4)}`;
    const invoicePayload = `mx_inv_${params.buyerId}_${Date.now()}_${uniqueSuffix}`;

    const createdOrder = await db.transaction(async (tx) => {
      const [ord] = await tx
        .insert(orders)
        .values({
          orderNumber,
          buyerId: params.buyerId,
          sellerId,
          status: 'PENDING_PAYMENT',
          currency: 'XTR',
          totalStars,
          commissionRatePercent: commissionPercent,
          commissionStars,
          sellerNetStars,
          invoicePayload,
          deliveryStatus: 'LOCKED',
        })
        .returning();

      for (const p of selectedProducts) {
        await tx.insert(orderItems).values({
          orderId: ord.id,
          productId: p.id,
          titleSnapshot: p.title,
          gameSnapshot: p.game,
          priceStarsSnapshot: p.priceStars,
          quantity: 1,
          deliveryMethodSnapshot: p.deliveryMethod,
        });
      }

      // Create notification for buyer and seller
      await tx.insert(notifications).values([
        {
          userId: params.buyerId,
          type: 'NEW_ORDER',
          title: `Создан заказ ${orderNumber}`,
          message: `Заказ на сумму ${totalStars} XTR (Telegram Stars) ожидает подтверждения оплаты.`,
        },
        {
          userId: sellerId,
          type: 'NEW_ORDER',
          title: `Новый заказ ${orderNumber}`,
          message: `Покупатель оформил заказ на сумму ${totalStars} XTR. Выдача произойдёт после подтверждения оплаты.`,
        },
      ]);

      return ord;
    });

    return createdOrder;
  } catch (error: any) {
    console.error('createOrderFromItems failed:', error);
    throw new Error(error.message || 'Не удалось создать заказ.', { cause: error });
  }
}

/**
 * Transactional, idempotent processor for Telegram Stars (XTR) successful_payment webhook.
 * Guarantees that duplicate webhooks with the same invoice_payload or telegram_payment_charge_id
 * NEVER create duplicate payment records, double-credit ledger, or double-deliver digital goods.
 */
export async function processTelegramStarsPayment(params: {
  invoicePayload: string;
  telegramPaymentChargeId: string;
  providerPaymentChargeId?: string;
  totalAmountStars: number;
  currency: string;
  rawMeta?: Record<string, unknown>;
}) {
  try {
    if (params.currency !== 'XTR') {
      throw new Error(`Неподдерживаемая валюта платежа: ${params.currency}. Разрешены только Telegram Stars (XTR).`);
    }

    return await db.transaction(async (tx) => {
      // 1. Check if this charge ID or invoice payload was already processed (Idempotency guard)
      const existingPayment = await tx
        .select()
        .from(payments)
        .where(
          or(
            eq(payments.telegramPaymentChargeId, params.telegramPaymentChargeId),
            eq(payments.invoicePayload, params.invoicePayload)
          )
        )
        .limit(1);

      if (existingPayment[0]) {
        const existingOrder = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, existingPayment[0].orderId))
          .limit(1);
        return {
          alreadyProcessed: true,
          order: existingOrder[0],
          payment: existingPayment[0],
        };
      }

      // 2. Locate order by invoice_payload
      const orderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.invoicePayload, params.invoicePayload))
        .limit(1);

      const ord = orderRows[0];
      if (!ord) {
        throw new Error('Заказ с указанным invoice_payload не найден.');
      }

      if (ord.status === 'PAID' || ord.status === 'DELIVERED') {
        const payRow = await tx
          .select()
          .from(payments)
          .where(eq(payments.orderId, ord.id))
          .limit(1);
        return {
          alreadyProcessed: true,
          order: ord,
          payment: payRow[0] || null,
        };
      }

      // 3. Verify exact amount match
      if (ord.totalStars !== params.totalAmountStars) {
        throw new Error(
          `Несоответствие суммы платежа: ожидалось ${ord.totalStars} XTR, получено ${params.totalAmountStars} XTR.`
        );
      }

      // 4. Record immutable payment
      const [insertedPayment] = await tx
        .insert(payments)
        .values({
          orderId: ord.id,
          invoicePayload: params.invoicePayload,
          telegramPaymentChargeId: params.telegramPaymentChargeId,
          providerPaymentChargeId: params.providerPaymentChargeId || null,
          currency: 'XTR',
          amountStars: params.totalAmountStars,
          status: 'SUCCEEDED',
          rawWebhookMeta: params.rawMeta || {},
        })
        .returning();

      // 5. Record 2% commission and immutable SellerLedger entries
      await tx.insert(commissions).values({
        orderId: ord.id,
        saleAmountStars: ord.totalStars,
        commissionPercent: ord.commissionRatePercent,
        commissionAmountStars: ord.commissionStars,
        sellerShareStars: ord.sellerNetStars,
        status: 'RECORDED',
      });

      await tx.insert(sellerLedger).values({
        sellerId: ord.sellerId,
        orderId: ord.id,
        entryType: 'SALE_CREDIT',
        grossStars: ord.totalStars,
        commissionStars: ord.commissionStars,
        netShareStars: ord.sellerNetStars,
        status: 'ACCOUNTED',
        note: `Учёт продажи по заказу ${ord.orderNumber}: оборот ${ord.totalStars} XTR, комиссия площадки 2% (${ord.commissionStars} XTR), расчётная доля продавца ${ord.sellerNetStars} XTR.`,
      });

      // 6. Gather digital payloads for automatic delivery
      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, ord.id));

      const payloads: string[] = [];
      let hasManualDelivery = false;

      for (const item of items) {
        if (item.deliveryMethodSnapshot === 'MANUAL') {
          hasManualDelivery = true;
        }
        const files = await tx
          .select()
          .from(productFiles)
          .where(eq(productFiles.productId, item.productId));

        if (files[0]) {
          payloads.push(`[${item.titleSnapshot}]\n${files[0].secretPayload}`);
        } else {
          payloads.push(
            `[${item.titleSnapshot}]\nПередача подтверждена. Код заказа: ${ord.orderNumber}`
          );
        }

        // Decrement stock and increment salesCount
        await tx
          .update(products)
          .set({
            stockCount: sql`GREATEST(0, ${products.stockCount} - 1)`,
            salesCount: sql`${products.salesCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(products.id, item.productId));
      }

      // 7. Generate protected time-limited delivery token
      const deliveryToken = crypto.randomBytes(24).toString('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 60 minutes TTL
      const finalOrderStatus = hasManualDelivery ? 'PAID' : 'DELIVERED';
      const finalDeliveryStatus = hasManualDelivery ? 'MANUAL_PENDING' : 'DELIVERED';

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          status: finalOrderStatus,
          deliveryStatus: finalDeliveryStatus,
          deliveryToken,
          deliveryTokenExpiresAt: expiresAt,
          deliveredPayloadSnapshot: payloads.join('\n\n---\n\n'),
          paidAt: new Date(),
          deliveredAt: hasManualDelivery ? null : new Date(),
        })
        .where(eq(orders.id, ord.id))
        .returning();

      // 8. Update seller aggregate stats
      await tx
        .update(sellerProfiles)
        .set({
          totalSalesCount: sql`${sellerProfiles.totalSalesCount} + 1`,
          totalGrossStars: sql`${sellerProfiles.totalGrossStars} + ${ord.totalStars}`,
          totalCommissionStars: sql`${sellerProfiles.totalCommissionStars} + ${ord.commissionStars}`,
          totalNetShareStars: sql`${sellerProfiles.totalNetShareStars} + ${ord.sellerNetStars}`,
        })
        .where(eq(sellerProfiles.userId, ord.sellerId));

      // 9. Create notifications for buyer & seller
      await tx.insert(notifications).values([
        {
          userId: ord.buyerId,
          type: 'PAYMENT_SUCCESS',
          title: `Оплата заказа ${ord.orderNumber} подтверждена`,
          message: `Получен платёж ${ord.totalStars} XTR (charge_id: ${params.telegramPaymentChargeId}). Цифровой товар разблокирован в разделе Заказы.`,
        },
        {
          userId: ord.sellerId,
          type: 'PAYMENT_SUCCESS',
          title: `Заказ ${ord.orderNumber} оплачен в Telegram Stars`,
          message: `Сумма: ${ord.totalStars} XTR. Комиссия площадки (2%): ${ord.commissionStars} XTR. Расчётная доля в журнале: ${ord.sellerNetStars} XTR.`,
        },
      ]);

      return {
        alreadyProcessed: false,
        order: updatedOrder,
        payment: insertedPayment,
      };
    });
  } catch (error: any) {
    console.error('processTelegramStarsPayment failed:', error);
    throw new Error(error.message || 'Ошибка проведения платежа Telegram Stars.', {
      cause: error,
    });
  }
}

export async function processStarRefund(params: {
  orderId: number;
  initiatedByUserId: number;
  reason: string;
}) {
  try {
    return await db.transaction(async (tx) => {
      const ordRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, params.orderId))
        .limit(1);
      const ord = ordRows[0];
      if (!ord) {
        throw new Error('Заказ не найден.');
      }
      if (ord.status === 'REFUNDED') {
        throw new Error('Возврат по этому заказу уже был выполнен.');
      }

      const payRows = await tx
        .select()
        .from(payments)
        .where(eq(payments.orderId, ord.id))
        .limit(1);
      const pay = payRows[0];
      if (!pay) {
        throw new Error('Запись об оплате Telegram Stars для данного заказа не найдена.');
      }

      const [refundRecord] = await tx
        .insert(refunds)
        .values({
          orderId: ord.id,
          paymentId: pay.id,
          telegramPaymentChargeId: pay.telegramPaymentChargeId,
          amountStars: pay.amountStars,
          reason: params.reason,
          initiatedByUserId: params.initiatedByUserId,
          status: 'COMPLETED',
        })
        .returning();

      await tx
        .update(payments)
        .set({ status: 'REFUNDED' })
        .where(eq(payments.id, pay.id));

      const [updatedOrder] = await tx
        .update(orders)
        .set({
          status: 'REFUNDED',
          deliveryStatus: 'LOCKED',
          deliveryToken: null,
          refundedAt: new Date(),
        })
        .where(eq(orders.id, ord.id))
        .returning();

      await tx
        .update(commissions)
        .set({ status: 'REVERSED_ON_REFUND' })
        .where(eq(commissions.orderId, ord.id));

      await tx.insert(sellerLedger).values({
        sellerId: ord.sellerId,
        orderId: ord.id,
        entryType: 'REFUND_DEBIT',
        grossStars: -ord.totalStars,
        commissionStars: -ord.commissionStars,
        netShareStars: -ord.sellerNetStars,
        status: 'REVERSED',
        note: `Возврат средств (refundStarPayment) по заказу ${ord.orderNumber}. Причина: ${params.reason}`,
      });

      await tx.insert(notifications).values([
        {
          userId: ord.buyerId,
          type: 'REFUND',
          title: `Возврат Stars по заказу ${ord.orderNumber}`,
          message: `Выполнен возврат ${pay.amountStars} XTR через refundStarPayment. Причина: ${params.reason}`,
        },
        {
          userId: ord.sellerId,
          type: 'REFUND',
          title: `Возврат по заказу ${ord.orderNumber}`,
          message: `Заказ ${ord.orderNumber} (${pay.amountStars} XTR) возвращён покупателю. Запись сторнирована в финансовом журнале.`,
        },
      ]);

      return {
        order: updatedOrder,
        refund: refundRecord,
        payment: pay,
      };
    });
  } catch (error: any) {
    console.error('processStarRefund failed:', error);
    throw new Error(error.message || 'Не удалось выполнить возврат платежа.', {
      cause: error,
    });
  }
}
