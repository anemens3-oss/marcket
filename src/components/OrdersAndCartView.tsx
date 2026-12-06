import React, { useEffect, useState } from 'react';
import {
  Download,
  Key,
  Lock,
  RefreshCw,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  MessageSquare,
} from 'lucide-react';
import { BuyerOrder, UserProfile } from '../types/marketplace.ts';
import { apiRequest } from '../lib/api.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface OrdersAndCartViewProps {
  currentUser: UserProfile | null;
  botConfigured: boolean;
  initialSubTab?: 'CART' | 'ORDERS';
  onCartChanged: () => void;
  onSelectProduct: (id: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const OrdersAndCartView: React.FC<OrdersAndCartViewProps> = ({
  currentUser,
  botConfigured,
  initialSubTab = 'ORDERS',
  onCartChanged,
  onSelectProduct,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'CART' | 'ORDERS'>(initialSubTab);
  const [cartData, setCartData] = useState<any>(null);
  const [ordersList, setOrdersList] = useState<BuyerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [unlockedContentByOrder, setUnlockedContentByOrder] = useState<
    Record<number, { content: string; fileName: string; downloads: number }>
  >({});
  const [reviewFormByOrder, setReviewFormByOrder] = useState<
    Record<number, { rating: number; comment: string }>
  >({});

  const loadAll = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const [cData, oData] = await Promise.all([
        apiRequest('/api/cart'),
        apiRequest<{ orders: BuyerOrder[] }>('/api/orders/my'),
      ]);
      setCartData(cData);
      setOrdersList(oData.orders || []);
    } catch (err: any) {
      onNotify(err.message || 'Ошибка загрузки корзины и заказов', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    loadAll();
  }, [currentUser]);

  if (!currentUser) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <div className="bg-[#171717] border border-[#333333] p-8">
          <h2 className="text-xl font-bold text-[#F1F0EC] mb-2">
            Корзина и история покупок
          </h2>
          <p className="text-sm text-[#92918C]">
            Войдите через Telegram Mini App или Google Sign-In в верхней панели для оформления заказов в Telegram Stars (XTR) и получения цифровых товаров.
          </p>
        </div>
      </div>
    );
  }

  const handleRemoveFromCart = async (productId: number) => {
    try {
      await apiRequest('/api/cart/remove', {
        method: 'POST',
        body: JSON.stringify({ productId }),
      });
      onCartChanged();
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка удаления из корзины', true);
    }
  };

  const handleCheckoutCart = async () => {
    const items = cartData?.items || [];
    if (!items.length) return;
    try {
      const res = await apiRequest<{
        order: BuyerOrder;
        invoiceUrl: string | null;
        paymentMode: string;
      }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          productIds: items.map((i: any) => i.productId),
        }),
      });

      onCartChanged();
      onNotify(
        `Создан заказ ${res.order.orderNumber} на сумму ${res.order.totalStars.toLocaleString('ru-RU')} ₽`
      );

      // If running inside Telegram WebApp and live invoiceUrl was returned, open native Stars invoice
      if (res.invoiceUrl && window.Telegram?.WebApp?.openInvoice) {
        window.Telegram.WebApp.openInvoice(res.invoiceUrl, async (status) => {
          if (status === 'paid') {
            onNotify('Счёт Telegram Stars оплачен. Проверяем webhook...');
          }
          await loadAll();
        });
      }

      setSubTab('ORDERS');
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Не удалось создать заказ', true);
    }
  };

  const handleConfirmStarsWebhook = async (orderId: number) => {
    try {
      await apiRequest(`/api/orders/${orderId}/confirm-stars-webhook`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify(
        'Платёж successful_payment (XTR) подтверждён! Цифровой товар разблокирован.'
      );
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка подтверждения платежа', true);
    }
  };

  const handleDownloadDigitalPayload = async (ord: BuyerOrder) => {
    if (!ord.deliveryToken) {
      onNotify('Защищённый токен выдачи отсутствует', true);
      return;
    }
    try {
      const res = await apiRequest<{
        orderNumber: string;
        downloadCount: number;
        expiresAt: string;
        digitalContent: string;
        fileName: string;
      }>(`/api/orders/${ord.id}/download?token=${encodeURIComponent(ord.deliveryToken)}`);

      setUnlockedContentByOrder((prev) => ({
        ...prev,
        [ord.id]: {
          content: res.digitalContent,
          fileName: res.fileName,
          downloads: res.downloadCount,
        },
      }));

      // Trigger browser file download (.txt manifest)
      const blob = new Blob([res.digitalContent], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      onNotify(`Цифровой пакет ${res.fileName} получен (скачивание #${res.downloadCount})`);
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка загрузки по защищённой ссылке', true);
    }
  };

  const handleRefreshToken = async (orderId: number) => {
    try {
      await apiRequest(`/api/orders/${orderId}/refresh-token`, {
        method: 'POST',
      });
      onNotify('Выпущена новая защищённая ссылка со сроком действия 60 минут');
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Не удалось обновить ссылку', true);
    }
  };

  const handleSubmitReview = async (orderId: number) => {
    const form = reviewFormByOrder[orderId] || { rating: 5, comment: '' };
    try {
      await apiRequest('/api/reviews', {
        method: 'POST',
        body: JSON.stringify({
          orderId,
          rating: form.rating,
          comment: form.comment,
        }),
      });
      onNotify('Отзыв подтверждённого покупателя опубликован');
      await loadAll();
    } catch (err: any) {
      onNotify(err.message || 'Не удалось опубликовать отзыв', true);
    }
  };

  const cartItemsList = cartData?.items || [];

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex items-center justify-between pb-6 border-b border-[#333333]">
        <div>
          <div className="text-xs text-[#92918C] font-mono-num">
            TELEGRAM STARS (XTR) · DIGITAL DELIVERY VAULT
          </div>
          <h1 className="text-2xl font-bold text-[#F1F0EC] mt-1">
            Корзина и цифровые заказы
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setSubTab('CART')}
            className={`px-4 py-2 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              subTab === 'CART'
                ? 'bg-[#C7A77A] text-[#101010] border-[#C7A77A]'
                : 'bg-[#171717] text-[#F1F0EC] border-[#333333]'
            }`}
          >
            Корзина ({cartItemsList.length})
          </button>
          <button
            onClick={() => setSubTab('ORDERS')}
            className={`px-4 py-2 text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              subTab === 'ORDERS'
                ? 'bg-[#C7A77A] text-[#101010] border-[#C7A77A]'
                : 'bg-[#171717] text-[#F1F0EC] border-[#333333]'
            }`}
          >
            Мои заказы ({ordersList.length})
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
          Синхронизация заказов...
        </div>
      ) : subTab === 'CART' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-4">
            {cartItemsList.length === 0 ? (
              <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
                Ваша корзина пуста. Перейдите в каталог, чтобы выбрать скины CS2, артефакты Dota 2 или лицензионные ключи.
              </div>
            ) : (
              <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333]">
                {cartItemsList.map((item: any) => (
                  <div
                    key={item.cartItemId}
                    className="p-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-14 bg-[#101010] border border-[#333333] overflow-hidden shrink-0">
                        <ResilientImage
                          src={item.coverUrl}
                          alt={item.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <div className="text-xs text-[#92918C]">
                          {item.game} · Продавец: {item.sellerName || 'MARKET X'}
                        </div>
                        <button
                          onClick={() => onSelectProduct(item.productId)}
                          className="text-sm font-semibold text-[#F1F0EC] hover:text-[#C7A77A] text-left cursor-pointer"
                        >
                          {item.title}
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <span className="text-sm font-bold font-mono-num text-[#C7A77A]">
                        {item.priceStars.toLocaleString('ru-RU')} ₽
                      </span>
                      <button
                        onClick={() => handleRemoveFromCart(item.productId)}
                        className="p-2 text-[#92918C] hover:text-[#C87575] cursor-pointer"
                        title="Удалить из корзины"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-4 bg-[#202020] border border-[#333333] p-6 space-y-5">
            <h2 className="text-base font-bold text-[#F1F0EC]">
              Сводка заказа (₽)
            </h2>
            <div className="space-y-2 text-xs font-mono-num border-y border-[#333333] py-4">
              <div className="flex justify-between">
                <span className="text-[#92918C]">Позиций в заказе</span>
                <span className="text-[#F1F0EC]">{cartItemsList.length}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#92918C]">Включённая комиссия площадки (2%)</span>
                <span className="text-[#92918C]">
                  {(cartData?.commissionStars || 0).toLocaleString('ru-RU')} ₽
                </span>
              </div>
              <div className="flex justify-between text-base font-bold pt-2">
                <span className="text-[#F1F0EC]">Итого к оплате</span>
                <span className="text-[#C7A77A]">
                  {(cartData?.totalStars || 0).toLocaleString('ru-RU')} ₽
                </span>
              </div>
            </div>
            <p className="text-[11px] text-[#92918C] leading-relaxed">
              На первой версии один заказ формируется для товаров одного продавца. Выдача ключей и файлов производится автоматически сразу после подтверждения оплаты.
            </p>
            <button
              onClick={handleCheckoutCart}
              disabled={cartItemsList.length === 0}
              className="w-full py-3 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] transition-colors disabled:opacity-40 cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" /> Оформить заказ ({(cartData?.totalStars || 0).toLocaleString('ru-RU')} ₽)
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {!botConfigured && (
            <div className="bg-[#202020] border border-[#333333] p-4 text-xs text-[#92918C] flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <strong className="text-[#C7A77A]">
                  Режим интеграционного предпросмотра Telegram Stars (XTR):
                </strong>{' '}
                Переменная <span className="font-mono-num text-[#F1F0EC]">TELEGRAM_BOT_TOKEN</span> ещё не указана в секретах окружения. Вы можете протестировать полный транзакционный цикл <span className="font-mono-num text-[#F1F0EC]">successful_payment</span>, расчёт комиссии 2% и выдачу защищённых ссылок кнопкой подтверждения webhook на карточке заказа.
              </div>
            </div>
          )}

          {ordersList.length === 0 ? (
            <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
              У вас пока нет оформленных заказов.
            </div>
          ) : (
            <div className="space-y-4">
              {ordersList.map((ord) => {
                const isPaid = ord.status === 'PAID' || ord.status === 'DELIVERED';
                const unlocked = unlockedContentByOrder[ord.id];
                const revForm = reviewFormByOrder[ord.id] || {
                  rating: 5,
                  comment: '',
                };

                return (
                  <div
                    key={ord.id}
                    className="bg-[#171717] border border-[#333333] p-6 space-y-5"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-4 border-b border-[#333333]">
                      <div>
                        <div className="text-xs text-[#92918C] font-mono-num">
                          <span>Заказ {ord.orderNumber}</span>
                          <span className="mx-2">·</span>
                          <span>
                            {new Date(ord.createdAt).toLocaleString('ru-RU')}
                          </span>
                          <span className="mx-2">·</span>
                          <span>Payload: {ord.invoicePayload}</span>
                        </div>
                        <div className="text-base font-bold text-[#F1F0EC] mt-1">
                          {ord.items.map((i) => i.titleSnapshot).join(', ')}
                        </div>
                      </div>

                      <div className="flex items-center gap-6 font-mono-num text-xs shrink-0">
                        <div>
                          <div className="text-[#92918C]">Сумма</div>
                          <div className="text-base font-bold text-[#C7A77A]">
                            {ord.totalStars.toLocaleString('ru-RU')} ₽
                          </div>
                        </div>
                        <div>
                          <div className="text-[#92918C]">Статус заказа</div>
                          <div
                            className={`font-bold ${
                              isPaid
                                ? 'text-[#8FA58D]'
                                : ord.status === 'REFUNDED'
                                  ? 'text-[#C87575]'
                                  : 'text-[#C7A77A]'
                            }`}
                          >
                            {ord.status}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Pending Payment Action */}
                    {ord.status === 'PENDING_PAYMENT' && (
                      <div className="bg-[#202020] border border-[#333333] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-3 text-xs text-[#92918C]">
                          <Lock className="w-4 h-4 text-[#C7A77A] shrink-0" />
                          <span>
                            Выдача цифрового товара заблокирована до получения подтверждения оплаты заказа.
                          </span>
                        </div>
                        <button
                          onClick={() => handleConfirmStarsWebhook(ord.id)}
                          className="px-5 py-2.5 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Оплатить {ord.totalStars.toLocaleString('ru-RU')} ₽ (Подтвердить оплату)
                        </button>
                      </div>
                    )}

                    {/* Digital Goods Delivery Vault (Unlocked only after payment) */}
                    {isPaid && (
                      <div className="bg-[#202020] border border-[#8FA58D]/50 p-5 space-y-4">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-bold text-[#8FA58D]">
                            <CheckCircle2 className="w-4 h-4" />
                            ОПЛАТА ПОДТВЕРЖДЕНА — ЦИФРОВОЙ КОНТЕЙНЕР РАЗБЛОКИРОВАН
                          </div>
                          <div className="text-xs text-[#92918C] font-mono-num">
                            Скачиваний зафиксировано: {ord.downloadCount} · Ссылка действует до:{' '}
                            {ord.deliveryTokenExpiresAt
                              ? new Date(ord.deliveryTokenExpiresAt).toLocaleTimeString('ru-RU')
                              : '—'}
                          </div>
                        </div>

                        <div className="bg-[#101010] border border-[#333333] p-4 font-mono-num text-xs text-[#F1F0EC] whitespace-pre-wrap">
                          {unlocked?.content || ord.deliveredPayloadSnapshot || 'Ключ готов к выдаче'}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            onClick={() => handleDownloadDigitalPayload(ord)}
                            className="px-4 py-2 bg-[#C7A77A] text-[#101010] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-4 h-4" /> Скачать по защищённой ссылке (.txt)
                          </button>
                          <button
                            onClick={() => handleRefreshToken(ord.id)}
                            className="px-3.5 py-2 bg-[#171717] border border-[#333333] text-[#F1F0EC] text-xs hover:border-[#C7A77A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Перевыпустить защищённую ссылку (60 мин)
                          </button>
                        </div>

                        {/* Verified Buyer Review Section */}
                        <div className="pt-4 border-t border-[#333333]">
                          {ord.review ? (
                            <div className="text-xs text-[#92918C]">
                              <span className="text-[#8FA58D] font-semibold">
                                Ваш отзыв опубликован ({ord.review.rating}/5 ★):
                              </span>{' '}
                              {ord.review.comment}
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="text-xs font-semibold text-[#F1F0EC] flex items-center gap-1.5">
                                <MessageSquare className="w-3.5 h-3.5 text-[#C7A77A]" />
                                Оставить отзыв о покупке (доступно только покупателю)
                              </div>
                              <div className="flex flex-col md:flex-row gap-2">
                                <select
                                  value={revForm.rating}
                                  onChange={(e) =>
                                    setReviewFormByOrder({
                                      ...reviewFormByOrder,
                                      [ord.id]: {
                                        ...revForm,
                                        rating: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#C7A77A] font-mono-num"
                                >
                                  <option value={5}>★★★★★ (5/5)</option>
                                  <option value={4}>★★★★☆ (4/5)</option>
                                  <option value={3}>★★★☆☆ (3/5)</option>
                                  <option value={2}>★★☆☆☆ (2/5)</option>
                                  <option value={1}>★☆☆☆☆ (1/5)</option>
                                </select>
                                <input
                                  type="text"
                                  value={revForm.comment}
                                  onChange={(e) =>
                                    setReviewFormByOrder({
                                      ...reviewFormByOrder,
                                      [ord.id]: {
                                        ...revForm,
                                        comment: e.target.value,
                                      },
                                    })
                                  }
                                  placeholder="Оцените скорость выдачи и соответствие описанию..."
                                  className="flex-1 bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                                />
                                <button
                                  onClick={() => handleSubmitReview(ord.id)}
                                  className="px-4 py-2 bg-[#292929] border border-[#C7A77A] text-[#C7A77A] text-xs font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Опубликовать отзыв
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
