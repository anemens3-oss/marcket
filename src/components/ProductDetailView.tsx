import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  Heart,
  Lock,
  ShoppingBag,
  Star,
  Check,
} from 'lucide-react';
import { ProductDetail, UserProfile } from '../types/marketplace.ts';
import { apiRequest } from '../lib/api.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface ProductDetailViewProps {
  productId: number;
  currentUser: UserProfile | null;
  favoriteIds: number[];
  onBack: () => void;
  onSelectProduct: (id: number) => void;
  onToggleFavorite: (id: number) => void;
  onAddToCart: (id: number) => void;
  onInstantBuy: (id: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  productId,
  currentUser,
  favoriteIds,
  onBack,
  onSelectProduct,
  onToggleFavorite,
  onAddToCart,
  onInstantBuy,
  onNotify,
}) => {
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeImageUrl, setActiveImageUrl] = useState<string>('');
  const [showComplaintForm, setShowComplaintForm] = useState(false);
  const [complaintReason, setComplaintReason] = useState('Несоответствие описания');
  const [complaintDetails, setComplaintDetails] = useState('');
  const [replyTextByReview, setReplyTextByReview] = useState<Record<number, string>>({});

  const loadProduct = async () => {
    setLoading(true);
    try {
      const data = await apiRequest<ProductDetail>(`/api/products/${productId}`);
      setProduct(data);
      setActiveImageUrl(data.gallery?.[0]?.url || data.coverUrl);
    } catch (err: any) {
      onNotify(err.message || 'Ошибка загрузки карточки товара', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProduct();
  }, [productId]);

  const handleSendComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onNotify('Войдите в аккаунт для отправки жалобы', true);
      return;
    }
    try {
      await apiRequest('/api/complaints', {
        method: 'POST',
        body: JSON.stringify({
          productId,
          reason: complaintReason,
          details: complaintDetails,
        }),
      });
      setComplaintDetails('');
      setShowComplaintForm(false);
      onNotify('Жалоба отправлена в отдел модерации MARKET X');
    } catch (err: any) {
      onNotify(err.message || 'Не удалось отправить жалобу', true);
    }
  };

  const handleSellerReply = async (reviewId: number) => {
    const reply = replyTextByReview[reviewId]?.trim();
    if (!reply) return;
    try {
      await apiRequest(`/api/seller/reviews/${reviewId}/reply`, {
        method: 'POST',
        body: JSON.stringify({ reply }),
      });
      onNotify('Ответ продавца опубликован');
      await loadProduct();
    } catch (err: any) {
      onNotify(err.message || 'Не удалось отправить ответ', true);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <div className="bg-[#171717] border border-[#333333] p-8 text-[#92918C] text-sm">
          Загрузка спецификации предмета...
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#92918C] hover:text-[#F1F0EC] mb-6"
        >
          <ArrowLeft className="w-4 h-4" /> Вернуться в каталог
        </button>
        <div className="bg-[#171717] border border-[#333333] p-8 text-[#C87575]">
          Товар не найден или снят с публикации.
        </div>
      </div>
    );
  }

  const isFav = favoriteIds.includes(product.id);
  const specsEntries = Object.entries(product.specsJson || {});

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8">
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#333333]">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-[#92918C] hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" /> Назад в каталог
        </button>
        <div className="text-xs text-[#92918C] font-mono-num">
          <span>{product.game}</span>
          <span className="mx-2">·</span>
          <span>{product.categoryName}</span>
          <span className="mx-2">·</span>
          <span>ID #{product.id}</span>
        </div>
      </div>

      {/* Contiguous 2-Column Purchase Architecture */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Gallery & Technical Specifications */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-[#171717] border border-[#333333] overflow-hidden">
            <div className="aspect-[16/10] w-full bg-[#101010]">
              <ResilientImage
                src={activeImageUrl || product.coverUrl}
                alt={product.title}
                game={product.game}
                className="w-full h-full object-cover"
              />
            </div>
            {product.gallery && product.gallery.length > 1 && (
              <div className="grid grid-cols-4 gap-2 p-3 border-t border-[#333333] bg-[#171717]">
                {product.gallery.map((img) => (
                  <button
                    key={img.id}
                    onClick={() => setActiveImageUrl(img.url)}
                    className={`aspect-[4/3] border overflow-hidden transition-opacity ${
                      activeImageUrl === img.url
                        ? 'border-[#C7A77A] opacity-100'
                        : 'border-[#333333] opacity-60 hover:opacity-100'
                    }`}
                  >
                    <ResilientImage
                      src={img.url}
                      alt={img.altText || product.title}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Description */}
          <div className="bg-[#171717] border border-[#333333] p-6">
            <h2 className="text-base font-semibold text-[#F1F0EC] mb-3">
              Описание цифрового предмета
            </h2>
            <p className="text-sm text-[#92918C] leading-relaxed">
              {product.description}
            </p>
          </div>

          {/* Technical Characteristics Table */}
          <div className="bg-[#171717] border border-[#333333] p-6">
            <h2 className="text-base font-semibold text-[#F1F0EC] mb-4">
              Технические характеристики и параметры передачи
            </h2>
            <div className="divide-y divide-[#333333] text-sm">
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#92918C]">Формат поставки</span>
                <span className="text-[#F1F0EC] font-medium text-right">
                  {product.format}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#92918C]">Тип лицензии / прав</span>
                <span className="text-[#F1F0EC] font-medium text-right">
                  {product.licenseType}
                </span>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <span className="text-[#92918C]">Механизм выдачи</span>
                <span className="text-[#F1F0EC] font-mono-num text-right">
                  {product.deliveryMethod}
                </span>
              </div>
              {specsEntries.map(([key, val]) => (
                <div key={key} className="py-2.5 flex justify-between gap-4">
                  <span className="text-[#92918C]">{key}</span>
                  <span className="text-[#F1F0EC] font-mono-num text-right">
                    {String(val)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Contiguous Purchase Module & Seller Trust */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-[#202020] border border-[#333333] p-6 space-y-6">
            <div>
              <div className="text-xs text-[#92918C] mb-2">
                <span>{product.game}</span>
                <span className="mx-2">·</span>
                <span>{product.categoryName}</span>
                <span className="mx-2">·</span>
                <span>В наличии: {product.stockCount} шт.</span>
              </div>
              <h1 className="text-2xl font-bold text-[#F1F0EC] leading-tight">
                {product.title}
              </h1>
            </div>

            <div className="py-4 border-y border-[#333333] flex items-baseline justify-between">
              <div>
                <div className="text-xs text-[#92918C]">Стоимость товара</div>
                <div className="text-3xl font-bold font-mono-num text-[#C7A77A] mt-1">
                  {product.priceStars.toLocaleString('ru-RU')} ₽
                </div>
              </div>
              <div className="text-right text-xs text-[#92918C] font-mono-num">
                <div>Комиссия 2% включена</div>
                <div className="mt-0.5 text-[#8FA58D]">Мгновенная выдача</div>
              </div>
            </div>

            {/* Security Gate Notice: Secret data never shown before purchase */}
            <div className="bg-[#171717] border border-[#333333] p-4 flex items-start gap-3">
              <Lock className="w-4 h-4 text-[#C7A77A] shrink-0 mt-0.5" />
              <div className="text-xs text-[#92918C] leading-relaxed">
                <strong className="text-[#F1F0EC] block mb-0.5">
                  Приватный цифровой контейнер защищён
                </strong>
                Ключи, ссылки и файлы хранятся в изолированном хранилище и
                раскрываются покупателю только после верификации{' '}
                <span className="font-mono-num text-[#F1F0EC]">successful_payment</span>.
              </div>
            </div>

            {/* Primary Action Buttons */}
            <div className="space-y-3">
              <button
                onClick={() => onInstantBuy(product.id)}
                disabled={product.stockCount < 1}
                className="w-full py-3.5 px-6 bg-[#C7A77A] text-[#101010] font-semibold text-sm hover:bg-[#d4b78c] transition-colors disabled:opacity-40 cursor-pointer whitespace-nowrap"
              >
                {product.stockCount > 0
                  ? `Купить сейчас за ${product.priceStars.toLocaleString('ru-RU')} ₽`
                  : 'Нет в наличии'}
              </button>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => onAddToCart(product.id)}
                  disabled={product.stockCount < 1}
                  className="py-2.5 px-4 bg-[#171717] border border-[#333333] text-[#F1F0EC] text-xs font-medium hover:border-[#C7A77A] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4" /> В корзину
                </button>
                <button
                  onClick={() => onToggleFavorite(product.id)}
                  className={`py-2.5 px-4 border text-xs font-medium transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap ${
                    isFav
                      ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                      : 'bg-[#171717] border-[#333333] text-[#F1F0EC] hover:border-[#92918C]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isFav ? 'fill-[#C7A77A]' : ''}`} />
                  {isFav ? 'В избранном' : 'В избранное'}
                </button>
              </div>
            </div>

            {/* Transfer & Purchase Terms */}
            <div className="space-y-2 pt-2 text-xs text-[#92918C]">
              <div>
                <span className="text-[#F1F0EC] font-medium">Условия передачи: </span>
                {product.transferTerms}
              </div>
              <div>
                <span className="text-[#F1F0EC] font-medium">Правила платформы: </span>
                {product.purchaseTerms}
              </div>
            </div>
          </div>

          {/* Seller Profile Box */}
          <div className="bg-[#171717] border border-[#333333] p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-[#92918C]">Верифицированный продавец</div>
                <div className="text-base font-bold text-[#F1F0EC] mt-0.5 flex items-center gap-2">
                  <span>{product.sellerName}</span>
                  {product.sellerVerified && (
                    <Check className="w-4 h-4 text-[#8FA58D]" />
                  )}
                </div>
              </div>
              <div className="text-right font-mono-num">
                <div className="text-sm font-semibold text-[#C7A77A] flex items-center justify-end gap-1">
                  <Star className="w-3.5 h-3.5 fill-[#C7A77A]" />
                  {product.sellerRating.toFixed(2)}
                </div>
                <div className="text-xs text-[#92918C]">
                  {product.sellerReviewsCount} отзывов · {product.sellerSalesCount || product.salesCount} продаж
                </div>
              </div>
            </div>
            {product.sellerBio && (
              <p className="text-xs text-[#92918C] leading-relaxed">
                {product.sellerBio}
              </p>
            )}
            <div className="pt-2 border-t border-[#333333] flex justify-between items-center">
              <span className="text-xs text-[#92918C] font-mono-num">
                Просмотров: {product.viewsCount} · Продано: {product.salesCount}
              </span>
              <button
                onClick={() => setShowComplaintForm(!showComplaintForm)}
                className="text-xs text-[#92918C] hover:text-[#C87575] inline-flex items-center gap-1 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" /> Пожаловаться
              </button>
            </div>

            {showComplaintForm && (
              <form
                onSubmit={handleSendComplaint}
                className="pt-4 mt-3 border-t border-[#333333] space-y-3"
              >
                <div className="text-xs font-semibold text-[#F1F0EC]">
                  Отправка жалобы в модерацию
                </div>
                <select
                  value={complaintReason}
                  onChange={(e) => setComplaintReason(e.target.value)}
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                >
                  <option value="Несоответствие описания">Несоответствие описания</option>
                  <option value="Подозрение на нарушение правил платформы">
                    Подозрение на нарушение правил платформы
                  </option>
                  <option value="Некорректная категория или цена">
                    Некорректная категория или цена
                  </option>
                </select>
                <textarea
                  value={complaintDetails}
                  onChange={(e) => setComplaintDetails(e.target.value)}
                  placeholder="Опишите причину обращения..."
                  required
                  rows={2}
                  className="w-full bg-[#101010] border border-[#333333] p-2.5 text-xs text-[#F1F0EC]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#C87575] text-[#101010] text-xs font-semibold cursor-pointer"
                >
                  Отправить жалобу
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      {/* Verified Buyer Reviews Section */}
      <div className="mt-12 pt-8 border-t border-[#333333]">
        <div className="flex items-baseline justify-between mb-6">
          <h2 className="text-xl font-bold text-[#F1F0EC]">
            Отзывы подтверждённых покупателей ({product.reviews.length})
          </h2>
          <span className="text-xs text-[#92918C]">
            Отзывы доступны только после оплаты заказа в Telegram Stars
          </span>
        </div>

        {product.reviews.length === 0 ? (
          <div className="bg-[#171717] border border-[#333333] p-6 text-sm text-[#92918C]">
            По данному предмету пока нет текстовых отзывов. Оформите покупку, чтобы оставить первый отзыв.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {product.reviews.map((rev) => (
              <div
                key={rev.id}
                className="bg-[#171717] border border-[#333333] p-5 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#F1F0EC]">{rev.buyerName}</span>
                  <span className="font-mono-num text-[#C7A77A]">
                    {'★'.repeat(rev.rating)} ({rev.rating}/5)
                  </span>
                </div>
                <p className="text-sm text-[#F1F0EC] leading-relaxed">{rev.comment}</p>
                <div className="text-[11px] text-[#92918C] font-mono-num">
                  Подтверждённая покупка ·{' '}
                  {new Date(rev.createdAt).toLocaleDateString('ru-RU')}
                </div>

                {rev.sellerReply && (
                  <div className="mt-3 pt-3 border-t border-[#333333] bg-[#202020] p-3 text-xs">
                    <div className="text-[#C7A77A] font-semibold mb-1">
                      Ответ продавца {product.sellerName}:
                    </div>
                    <div className="text-[#F1F0EC]">{rev.sellerReply}</div>
                  </div>
                )}

                {!rev.sellerReply &&
                  currentUser &&
                  currentUser.id === product.sellerId && (
                    <div className="pt-2 flex gap-2">
                      <input
                        type="text"
                        value={replyTextByReview[rev.id] || ''}
                        onChange={(e) =>
                          setReplyTextByReview({
                            ...replyTextByReview,
                            [rev.id]: e.target.value,
                          })
                        }
                        placeholder="Ответить покупателю от лица продавца..."
                        className="flex-1 bg-[#101010] border border-[#333333] px-3 py-1.5 text-xs text-[#F1F0EC]"
                      />
                      <button
                        onClick={() => handleSellerReply(rev.id)}
                        className="px-3 py-1.5 bg-[#C7A77A] text-[#101010] text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        Ответить
                      </button>
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Similar Products */}
      {product.similarProducts && product.similarProducts.length > 0 && (
        <div className="mt-12 pt-8 border-t border-[#333333]">
          <h2 className="text-xl font-bold text-[#F1F0EC] mb-6">
            Похожие товары в категории {product.game}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {product.similarProducts.map((sim) => (
              <div
                key={sim.id}
                onClick={() => onSelectProduct(sim.id)}
                className="bg-[#202020] border border-[#333333] hover:border-[#C7A77A] transition-colors cursor-pointer flex flex-col"
              >
                <div className="aspect-[4/3] w-full bg-[#171717] overflow-hidden">
                  <ResilientImage
                    src={sim.coverUrl}
                    alt={sim.title}
                    game={sim.game}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-[#92918C] mb-1">{sim.game}</div>
                    <h3 className="text-sm font-semibold text-[#F1F0EC] line-clamp-1">
                      {sim.title}
                    </h3>
                  </div>
                  <div className="mt-3 pt-3 border-t border-[#333333] flex items-center justify-between">
                    <span className="text-sm font-bold font-mono-num text-[#C7A77A]">
                      {sim.priceStars.toLocaleString('ru-RU')} ₽
                    </span>
                    <span className="text-xs text-[#92918C]">Открыть →</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
