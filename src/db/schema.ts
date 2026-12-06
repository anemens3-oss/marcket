import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(), // Firebase Auth UID or tg:<telegramId>
    telegramId: text('telegram_id').unique(),
    username: text('username'),
    firstName: text('first_name').notNull().default('Пользователь'),
    lastName: text('last_name'),
    email: text('email'),
    avatarUrl: text('avatar_url'),
    role: text('role').notNull().default('USER'), // USER | SELLER | ADMIN
    isBlocked: boolean('is_blocked').notNull().default(false),
    blockReason: text('block_reason'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    index('users_telegram_id_idx').on(table.telegramId),
  ]
);

// 2. SellerProfile
export const sellerProfiles = pgTable(
  'seller_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    displayName: text('display_name').notNull(),
    slug: text('slug').notNull().unique(),
    bio: text('bio').notNull().default(''),
    rating: integer('rating').notNull().default(500), // stored as x100 (e.g., 495 = 4.95)
    reviewsCount: integer('reviews_count').notNull().default(0),
    totalSalesCount: integer('total_sales_count').notNull().default(0),
    totalViewsCount: integer('total_views_count').notNull().default(0),
    totalGrossStars: integer('total_gross_stars').notNull().default(0),
    totalCommissionStars: integer('total_commission_stars').notNull().default(0),
    totalNetShareStars: integer('total_net_share_stars').notNull().default(0),
    isVerified: boolean('is_verified').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('seller_profiles_rating_idx').on(table.rating)]
);

// 3. Category
export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    game: text('game').notNull(),
    description: text('description').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('categories_game_idx').on(table.game)]
);

// 4. Product
export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    sellerId: integer('seller_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => categories.id, { onDelete: 'restrict' })
      .notNull(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    game: text('game').notNull(), // CS2 | Dota 2 | Rust | Valorant | Digital | DLC
    priceStars: integer('price_stars').notNull(), // Price in Telegram Stars (XTR)
    coverUrl: text('cover_url').notNull(),
    specsJson: jsonb('specs_json').notNull().default({}), // Wear, Float, Pattern, Rarity, Edition
    format: text('format').notNull().default('Steam Trade / Digital Key'),
    licenseType: text('license_type').notNull().default('Personal Transfer'),
    deliveryMethod: text('delivery_method').notNull().default('KEY'), // FILE | KEY | LINK | MANUAL
    transferTerms: text('transfer_terms').notNull().default('Мгновенная выдача после подтверждения оплаты successful_payment в Telegram Stars (XTR).'),
    purchaseTerms: text('purchase_terms').notNull().default('Передача осуществляется в полном соответствии с правилами игровой платформы.'),
    status: text('status').notNull().default('PENDING_MODERATION'), // DRAFT | PENDING_MODERATION | ACTIVE | REJECTED | ARCHIVED
    moderationNote: text('moderation_note'),
    stockCount: integer('stock_count').notNull().default(1),
    viewsCount: integer('views_count').notNull().default(0),
    salesCount: integer('sales_count').notNull().default(0),
    isFeatured: boolean('is_featured').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('products_seller_idx').on(table.sellerId),
    index('products_category_idx').on(table.categoryId),
    index('products_game_idx').on(table.game),
    index('products_status_idx').on(table.status),
    index('products_price_idx').on(table.priceStars),
  ]
);

// 5. ProductImage
export const productImages = pgTable(
  'product_images',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    url: text('url').notNull(),
    altText: text('alt_text').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [index('product_images_product_idx').on(table.productId)]
);

// 6. ProductFile (Private digital payload - never exposed before confirmed payment)
export const productFiles = pgTable(
  'product_files',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    deliveryType: text('delivery_type').notNull().default('KEY'), // FILE | KEY | LINK | MANUAL
    secretPayload: text('secret_payload').notNull(), // License key, activation code, protected link, or manual instruction
    fileName: text('file_name'),
    filePath: text('file_path'),
    mimeType: text('mime_type'),
    fileSizeBytes: integer('file_size_bytes'),
    sha256Hash: text('sha256_hash'),
    avScanStatus: text('av_scan_status').notNull().default('CLEAN'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('product_files_product_idx').on(table.productId)]
);

// 7. Favorite
export const favorites = pgTable(
  'favorites',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('favorites_user_product_uniq').on(table.userId, table.productId),
  ]
);

// 8. Cart
export const carts = pgTable('carts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 9. CartItem
export const cartItems = pgTable(
  'cart_items',
  {
    id: serial('id').primaryKey(),
    cartId: integer('cart_id')
      .references(() => carts.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    quantity: integer('quantity').notNull().default(1),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('cart_items_cart_product_uniq').on(table.cartId, table.productId),
  ]
);

// 10. Order (One seller per order in v1)
export const orders = pgTable(
  'orders',
  {
    id: serial('id').primaryKey(),
    orderNumber: text('order_number').notNull().unique(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    sellerId: integer('seller_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    status: text('status').notNull().default('PENDING_PAYMENT'), // PENDING_PAYMENT | PAID | DELIVERED | REFUNDED | CANCELLED
    currency: text('currency').notNull().default('XTR'),
    totalStars: integer('total_stars').notNull(),
    commissionRatePercent: integer('commission_rate_percent').notNull().default(2),
    commissionStars: integer('commission_stars').notNull(),
    sellerNetStars: integer('seller_net_stars').notNull(),
    invoicePayload: text('invoice_payload').notNull().unique(),
    deliveryStatus: text('delivery_status').notNull().default('LOCKED'), // LOCKED | READY | DELIVERED | MANUAL_PENDING
    deliveryToken: text('delivery_token'),
    deliveryTokenExpiresAt: timestamp('delivery_token_expires_at'),
    downloadCount: integer('download_count').notNull().default(0),
    deliveredPayloadSnapshot: text('delivered_payload_snapshot'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    paidAt: timestamp('paid_at'),
    deliveredAt: timestamp('delivered_at'),
    refundedAt: timestamp('refunded_at'),
  },
  (table) => [
    index('orders_buyer_idx').on(table.buyerId),
    index('orders_seller_idx').on(table.sellerId),
    index('orders_status_idx').on(table.status),
  ]
);

// 11. OrderItem
export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'restrict' })
      .notNull(),
    titleSnapshot: text('title_snapshot').notNull(),
    gameSnapshot: text('game_snapshot').notNull(),
    priceStarsSnapshot: integer('price_stars_snapshot').notNull(),
    quantity: integer('quantity').notNull().default(1),
    deliveryMethodSnapshot: text('delivery_method_snapshot').notNull(),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)]
);

// 12. Payment (Immutable record of Telegram Stars XTR payments)
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'restrict' })
      .notNull()
      .unique(),
    invoicePayload: text('invoice_payload').notNull().unique(),
    telegramPaymentChargeId: text('telegram_payment_charge_id').notNull().unique(),
    providerPaymentChargeId: text('provider_payment_charge_id'),
    currency: text('currency').notNull().default('XTR'),
    amountStars: integer('amount_stars').notNull(),
    status: text('status').notNull().default('SUCCEEDED'), // SUCCEEDED | REFUNDED
    rawWebhookMeta: jsonb('raw_webhook_meta').notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('payments_charge_id_uniq').on(table.telegramPaymentChargeId),
  ]
);

// 13. Refund
export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'restrict' })
    .notNull()
    .unique(),
  paymentId: integer('payment_id')
    .references(() => payments.id, { onDelete: 'restrict' })
    .notNull(),
  telegramPaymentChargeId: text('telegram_payment_charge_id').notNull(),
  amountStars: integer('amount_stars').notNull(),
  reason: text('reason').notNull(),
  initiatedByUserId: integer('initiated_by_user_id')
    .references(() => users.id, { onDelete: 'restrict' })
    .notNull(),
  status: text('status').notNull().default('COMPLETED'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Commission (2% platform fee accounting record per order)
export const commissions = pgTable('commissions', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id, { onDelete: 'restrict' })
    .notNull()
    .unique(),
  saleAmountStars: integer('sale_amount_stars').notNull(),
  commissionPercent: integer('commission_percent').notNull().default(2),
  commissionAmountStars: integer('commission_amount_stars').notNull(), // Math.round(sale_amount * 0.02) or exact integer stars
  sellerShareStars: integer('seller_share_stars').notNull(),
  status: text('status').notNull().default('RECORDED'), // RECORDED | REVERSED_ON_REFUND
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. SellerLedger (Immutable financial ledger entries)
export const sellerLedger = pgTable(
  'seller_ledger',
  {
    id: serial('id').primaryKey(),
    sellerId: integer('seller_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    orderId: integer('order_id').references(() => orders.id, {
      onDelete: 'restrict',
    }),
    entryType: text('entry_type').notNull(), // SALE_CREDIT | PLATFORM_COMMISSION_2PCT | REFUND_DEBIT | SETTLEMENT_RECORD
    grossStars: integer('gross_stars').notNull(),
    commissionStars: integer('commission_stars').notNull(),
    netShareStars: integer('net_share_stars').notNull(),
    status: text('status').notNull().default('ACCOUNTED'), // ACCOUNTED | REVERSED | SETTLED
    note: text('note').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('seller_ledger_seller_idx').on(table.sellerId)]
);

// 16. Payout (Accounting registry for external legal settlements, never fake auto-split)
export const payouts = pgTable(
  'payouts',
  {
    id: serial('id').primaryKey(),
    sellerId: integer('seller_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    amountStarsEquivalent: integer('amount_stars_equivalent').notNull(),
    settlementMethod: text('settlement_method').notNull().default('РЕЕСТР ВЗАИМОРАСЧЁТОВ'),
    status: text('status').notNull().default('PENDING_VERIFICATION'), // PENDING_VERIFICATION | APPROVED_IN_REGISTRY | REJECTED
    referenceCode: text('reference_code').notNull(),
    comment: text('comment').notNull().default('Учётная запись для будущей расчётной ведомости (Telegram Stars не поддерживают авто-сплит).'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    processedAt: timestamp('processed_at'),
  },
  (table) => [index('payouts_seller_idx').on(table.sellerId)]
);

// 17. Review (Strictly requires confirmed purchase)
export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    orderId: integer('order_id')
      .references(() => orders.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    buyerId: integer('buyer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    sellerId: integer('seller_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    rating: integer('rating').notNull(), // 1..5
    comment: text('comment').notNull(),
    sellerReply: text('seller_reply'),
    sellerRepliedAt: timestamp('seller_replied_at'),
    status: text('status').notNull().default('PUBLISHED'), // PUBLISHED | HIDDEN_BY_MODERATION
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('reviews_product_idx').on(table.productId),
    index('reviews_seller_idx').on(table.sellerId),
  ]
);

// 18. Complaint
export const complaints = pgTable(
  'complaints',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, {
      onDelete: 'set null',
    }),
    orderId: integer('order_id').references(() => orders.id, {
      onDelete: 'set null',
    }),
    reason: text('reason').notNull(),
    details: text('details').notNull(),
    status: text('status').notNull().default('OPEN'), // OPEN | IN_REVIEW | RESOLVED | DISMISSED
    resolutionNote: text('resolution_note'),
    resolvedByAdminId: integer('resolved_by_admin_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at'),
  },
  (table) => [index('complaints_status_idx').on(table.status)]
);

// 19. Notification
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // NEW_ORDER | PAYMENT_SUCCESS | ITEM_DELIVERED | NEW_REVIEW | COMPLAINT | PRODUCT_APPROVED | PRODUCT_REJECTED | SUPPORT_REPLY | REFUND
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    telegramDelivered: boolean('telegram_delivered').notNull().default(false),
    retryCount: integer('retry_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_user_idx').on(table.userId)]
);

// 20. SupportTicket
export const supportTickets = pgTable(
  'support_tickets',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    orderId: integer('order_id').references(() => orders.id, {
      onDelete: 'set null',
    }),
    category: text('category').notNull().default('GENERAL'), // GENERAL | PAYMENT | DELIVERY | SELLER_DISPUTE
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    adminReply: text('admin_reply'),
    status: text('status').notNull().default('OPEN'), // OPEN | ANSWERED | CLOSED
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('support_tickets_user_idx').on(table.userId)]
);

// 21. AdminLog
export const adminLogs = pgTable(
  'admin_logs',
  {
    id: serial('id').primaryKey(),
    adminId: integer('admin_id')
      .references(() => users.id, { onDelete: 'restrict' })
      .notNull(),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(), // USER | PRODUCT | ORDER | COMPLAINT | SETTING | REVIEW
    targetId: text('target_id').notNull(),
    reason: text('reason').notNull(),
    changesJson: jsonb('changes_json').notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('admin_logs_created_idx').on(table.createdAt)]
);

// 22. Setting
export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value').notNull(),
  description: text('description').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  sellerProfile: one(sellerProfiles, {
    fields: [users.id],
    references: [sellerProfiles.userId],
  }),
  products: many(products),
  favorites: many(favorites),
  notifications: many(notifications),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  seller: one(users, {
    fields: [products.sellerId],
    references: [users.id],
  }),
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  images: many(productImages),
  files: many(productFiles),
  reviews: many(reviews),
}));
