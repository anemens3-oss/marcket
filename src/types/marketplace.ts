export interface CategoryItem {
  id: number;
  slug: string;
  name: string;
  game: string;
  description: string;
  sortOrder: number;
}

export interface SellerSummary {
  id: number;
  userId: number;
  displayName: string;
  slug: string;
  bio: string;
  rating: number;
  ratingFormatted?: number;
  reviewsCount: number;
  totalSalesCount: number;
  totalViewsCount: number;
  totalGrossStars: number;
  totalCommissionStars: number;
  totalNetShareStars: number;
  isVerified: boolean;
}

export interface CatalogProduct {
  id: number;
  slug: string;
  title: string;
  description: string;
  game: string;
  priceStars: number;
  coverUrl: string;
  specsJson: Record<string, string>;
  format: string;
  licenseType: string;
  deliveryMethod: string;
  stockCount: number;
  viewsCount: number;
  salesCount: number;
  isFeatured: boolean;
  createdAt: string;
  categoryName: string;
  categorySlug: string;
  sellerId: number;
  sellerName: string;
  sellerRating: number;
  sellerReviewsCount: number;
  sellerVerified: boolean;
}

export interface ProductReviewItem {
  id: number;
  rating: number;
  comment: string;
  sellerReply: string | null;
  sellerRepliedAt: string | null;
  createdAt: string;
  buyerName: string;
}

export interface ProductDetail extends CatalogProduct {
  transferTerms: string;
  purchaseTerms: string;
  status: string;
  categoryId: number;
  sellerBio: string | null;
  sellerSalesCount: number | null;
  gallery: Array<{
    id: number;
    productId: number;
    url: string;
    altText: string;
    sortOrder: number;
  }>;
  reviews: ProductReviewItem[];
  similarProducts: Array<{
    id: number;
    slug: string;
    title: string;
    game: string;
    priceStars: number;
    coverUrl: string;
  }>;
}

export interface UserProfile {
  id: number;
  uid: string;
  telegramId: string | null;
  username: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
  role: 'USER' | 'SELLER' | 'ADMIN';
  isBlocked: boolean;
}

export interface BuyerOrder {
  id: number;
  orderNumber: string;
  buyerId: number;
  sellerId: number;
  status: 'PENDING_PAYMENT' | 'PAID' | 'DELIVERED' | 'REFUNDED' | 'CANCELLED';
  currency: string;
  totalStars: number;
  commissionRatePercent: number;
  commissionStars: number;
  sellerNetStars: number;
  invoicePayload: string;
  deliveryStatus: string;
  deliveryToken: string | null;
  deliveryTokenExpiresAt: string | null;
  downloadCount: number;
  deliveredPayloadSnapshot: string | null;
  createdAt: string;
  paidAt: string | null;
  deliveredAt: string | null;
  refundedAt: string | null;
  items: Array<{
    id: number;
    orderId: number;
    productId: number;
    titleSnapshot: string;
    gameSnapshot: string;
    priceStarsSnapshot: number;
    quantity: number;
    deliveryMethodSnapshot: string;
  }>;
  review: {
    id: number;
    rating: number;
    comment: string;
  } | null;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}
