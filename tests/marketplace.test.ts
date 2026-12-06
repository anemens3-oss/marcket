import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import * as dotenv from 'dotenv';
import { eq } from 'drizzle-orm';
import { db, pool } from '../src/db/index.ts';
import {
  commissions,
  notifications,
  orderItems,
  orders,
  payments,
  productFiles,
  productImages,
  products,
  refunds,
  sellerLedger,
  users,
} from '../src/db/schema.ts';
import {
  calculatePlatformCommission,
  createOrderFromItems,
  ensureCatalogSeeded,
  getProductDetailsPublic,
  listPublicCatalog,
  processStarRefund,
  processTelegramStarsPayment,
  upsertUserByAuth,
} from '../src/db/repository.ts';
import { verifyTelegramInitData } from '../src/middleware/auth.ts';

dotenv.config();

function buildSignedTelegramInitData(
  botToken: string,
  tgUser: { id: number; first_name: string; username: string },
  authDateSec: number
): string {
  const userJson = JSON.stringify(tgUser);
  const params = new URLSearchParams();
  params.set('auth_date', String(authDateSec));
  params.set('query_id', 'AAHdF6IQAAAAAN0XohDhrOrc');
  params.set('user', userJson);

  const pairs: string[] = [];
  params.forEach((v, k) => {
    pairs.push(`${k}=${v}`);
  });
  pairs.sort();
  const dataCheckString = pairs.join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();
  const hash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  params.set('hash', hash);
  return params.toString();
}

async function runTests() {
  console.log('=== MARKET X INTEGRATION & SECURITY TEST SUITE ===');

  // 0. Verify empty catalog on first entry
  await ensureCatalogSeeded();
  const initialCatalog = await listPublicCatalog({});
  assert.equal(
    initialCatalog.items.length,
    0,
    'On first entry there must be 0 products for sale in the catalog'
  );
  console.log('[PASS] 0. При первом входе товаров в продаже нет (пустой каталог)');

  // 1. Authorization: Telegram Mini App initData HMAC-SHA256 verification
  const testBotToken = '123456789:AAH_TEST_TOKEN_FOR_INITDATA_HMAC_CHECK';
  const nowSec = Math.floor(Date.now() / 1000);
  const validInitData = buildSignedTelegramInitData(
    testBotToken,
    { id: 9012026, first_name: 'Алексей', username: 'alex_marketx' },
    nowSec
  );

  const verified = verifyTelegramInitData(validInitData, testBotToken);
  assert.ok(verified, 'Valid Telegram initData must pass HMAC verification');
  assert.equal(verified?.telegramId, '9012026');
  assert.equal(verified?.username, 'alex_marketx');

  const tamperedInitData = validInitData.replace('9012026', '9999999');
  assert.equal(
    verifyTelegramInitData(tamperedInitData, testBotToken),
    null,
    'Tampered Telegram ID in initData must be rejected'
  );
  console.log('[PASS] 1. Авторизация и криптографическая проверка Telegram initData');

  // 2. Registration & User Sync in PostgreSQL
  const sellerUser = await upsertUserByAuth({
    uid: `test:seller:${Date.now()}`,
    telegramId: String(Math.floor(10000000 + Math.random() * 80000000)),
    username: 'test_seller_mx',
    firstName: 'Тестовый Продавец',
    lastName: null,
    email: null,
  });
  const buyerUser = await upsertUserByAuth({
    uid: `test:buyer:${Date.now()}`,
    telegramId: String(Math.floor(10000000 + Math.random() * 80000000)),
    username: 'test_buyer_mx',
    firstName: 'Тестовый Покупатель',
    lastName: null,
    email: null,
  });
  const adminUser = await upsertUserByAuth({
    uid: `test:admin:${Date.now()}`,
    telegramId: null,
    username: 'anemens3',
    firstName: 'Admin',
    lastName: null,
    email: 'anemens3@gmail.com',
  });
  assert.equal(sellerUser.role, 'USER');
  assert.equal(adminUser.role, 'ADMIN', 'Owner email must receive ADMIN role');
  console.log('[PASS] 2. Регистрация пользователей и разграничение ролей (RBAC)');

  // 3. Creating an announcement (Photo + Title + Description + Price in Rubles) -> Appears in Catalog
  const [createdProduct] = await db
    .insert(products)
    .values({
      sellerId: sellerUser.id,
      categoryId: 1,
      slug: `test-karambit-${Date.now()}`,
      title: 'Тестовый Karambit | Industrial Steel',
      description: 'Тестовое объявление с ценой в рублях для проверки публикации в каталог',
      game: 'CS2',
      priceStars: 4500, // 4 500 ₽
      coverUrl: '/src/assets/images/hero_karambit_obsidian_1796561230451.jpg',
      deliveryMethod: 'KEY',
      status: 'ACTIVE',
      stockCount: 2,
    })
    .returning();

  const secretKeyPayload = 'SECRET-KEY-RUB-4500-DO-NOT-LEAK';
  await db.insert(productFiles).values({
    productId: createdProduct.id,
    deliveryType: 'KEY',
    secretPayload: secretKeyPayload,
    fileName: 'secret-key.txt',
  });

  const catalogAfterPublish = await listPublicCatalog({});
  assert.equal(
    catalogAfterPublish.items.some((i) => i.id === createdProduct.id),
    true,
    'Published announcement must immediately appear in the Catalog'
  );

  const publicView = await getProductDetailsPublic(createdProduct.id);
  assert.ok(publicView);
  assert.equal(
    JSON.stringify(publicView).includes(secretKeyPayload),
    false,
    'Public product endpoint must NEVER leak private secretPayload'
  );
  console.log('[PASS] 3. Создание объявления (фото, название, описание, цена в ₽) и появление в Каталоге');

  // 4. Commission 2% Calculation & Order Creation
  const comm = calculatePlatformCommission(4500, 2);
  assert.equal(comm.commissionStars, 90, '2% of 4500 ₽ must equal 90 ₽');
  assert.equal(comm.sellerNetStars, 4410, '98% seller share must equal 4410 ₽');

  const order = await createOrderFromItems({
    buyerId: buyerUser.id,
    productIds: [createdProduct.id],
  });
  assert.equal(order.status, 'PENDING_PAYMENT');
  assert.equal(order.totalStars, 4500);
  assert.equal(order.commissionStars, 90);
  console.log('[PASS] 4. Создание заказа в рублях (₽) и расчёт комиссии 2%');

  // 5. Payment Processing & Digital Delivery Unlock
  const chargeId = `tg_charge_test_${Date.now()}`;
  const firstPaymentResult = await processTelegramStarsPayment({
    invoicePayload: order.invoicePayload,
    telegramPaymentChargeId: chargeId,
    providerPaymentChargeId: 'prov_1',
    totalAmountStars: 4500,
    currency: 'XTR',
  });

  assert.equal(firstPaymentResult.alreadyProcessed, false);
  assert.equal(firstPaymentResult.order.status, 'DELIVERED');
  assert.ok(firstPaymentResult.order.deliveryToken, 'Delivery token must be generated');
  assert.ok(
    firstPaymentResult.order.deliveredPayloadSnapshot?.includes(secretKeyPayload),
    'Paid order must unlock the secret digital payload'
  );
  console.log('[PASS] 5. Проведение оплаты и выдача цифрового товара');

  // 6. Duplicate Webhook Idempotency Check
  const duplicateWebhookResult = await processTelegramStarsPayment({
    invoicePayload: order.invoicePayload,
    telegramPaymentChargeId: chargeId,
    providerPaymentChargeId: 'prov_1',
    totalAmountStars: 4500,
    currency: 'XTR',
  });

  assert.equal(
    duplicateWebhookResult.alreadyProcessed,
    true,
    'Duplicate webhook MUST be flagged as alreadyProcessed'
  );

  const paymentRecords = await db
    .select()
    .from(payments)
    .where(eq(payments.orderId, order.id));
  assert.equal(paymentRecords.length, 1);

  const ledgerRecordsAfterPay = await db
    .select()
    .from(sellerLedger)
    .where(eq(sellerLedger.orderId, order.id));
  assert.equal(ledgerRecordsAfterPay.length, 1);
  console.log('[PASS] 6. Защита от повторного webhook (идемпотентность платежей и выдачи)');

  // 7. Refund & Financial Ledger Reversal
  const refundResult = await processStarRefund({
    orderId: order.id,
    initiatedByUserId: adminUser.id,
    reason: 'Тестовый возврат',
  });

  assert.equal(refundResult.order.status, 'REFUNDED');
  assert.equal(refundResult.order.deliveryToken, null);

  const commAfterRefund = await db
    .select()
    .from(commissions)
    .where(eq(commissions.orderId, order.id));
  assert.equal(commAfterRefund[0].status, 'REVERSED_ON_REFUND');
  console.log('[PASS] 7. Возврат средств и сторнирование комиссии в журнале');

  // Cleanup temporary test rows so the database remains clean on first entry
  await db.delete(refunds).where(eq(refunds.orderId, order.id));
  await db.delete(payments).where(eq(payments.orderId, order.id));
  await db.delete(commissions).where(eq(commissions.orderId, order.id));
  await db.delete(sellerLedger).where(eq(sellerLedger.orderId, order.id));
  await db.delete(orderItems).where(eq(orderItems.orderId, order.id));
  await db.delete(orders).where(eq(orders.id, order.id));
  await db.delete(productFiles).where(eq(productFiles.productId, createdProduct.id));
  await db.delete(productImages).where(eq(productImages.productId, createdProduct.id));
  await db.delete(products).where(eq(products.id, createdProduct.id));
  await db.delete(notifications).where(eq(notifications.userId, sellerUser.id));
  await db.delete(notifications).where(eq(notifications.userId, buyerUser.id));
  await db.delete(users).where(eq(users.id, sellerUser.id));
  await db.delete(users).where(eq(users.id, buyerUser.id));
  await db.delete(users).where(eq(users.id, adminUser.id));

  console.log('=== ВСЕ ТЕСТЫ MARKET X УСПЕШНО ПРОЙДЕНЫ ===');
  await pool.end();
}

runTests().catch(async (err) => {
  console.error('TEST FAILURE:', err);
  await pool.end();
  process.exit(1);
});
