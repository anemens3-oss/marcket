import React, { useEffect, useState } from 'react';
import { ShieldAlert, RotateCcw, Check, Ban, Settings } from 'lucide-react';
import { UserProfile } from '../types/marketplace.ts';
import { apiRequest } from '../lib/api.ts';

interface AdminPanelViewProps {
  currentUser: UserProfile | null;
  adminBootstrapAvailable: boolean;
  onUserUpdated: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentUser,
  adminBootstrapAvailable,
  onUserUpdated,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<
    | 'DASHBOARD'
    | 'USERS'
    | 'PRODUCTS'
    | 'ORDERS'
    | 'FINANCE'
    | 'REPORTS'
    | 'SETTINGS'
    | 'ADMIN_LOGS'
  >('DASHBOARD');
  const [adminData, setAdminData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [userSearch, setUserSearch] = useState('');

  const loadAdminOverview = async () => {
    if (!currentUser || currentUser.role !== 'ADMIN') return;
    setLoading(true);
    try {
      const data = await apiRequest('/api/admin/overview');
      setAdminData(data);
    } catch (err: any) {
      onNotify(err.message || 'Ошибка загрузки админ-панели', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'ADMIN') {
      loadAdminOverview();
    }
  }, [currentUser]);

  const handleElevateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/elevate', {
        method: 'POST',
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      setPasscodeInput('');
      onNotify('Права администратора MARKET X подтверждены');
      onUserUpdated();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка подтверждения прав администратора', true);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <div className="bg-[#171717] border border-[#333333] p-8">
          <h2 className="text-xl font-bold text-[#F1F0EC] mb-2">
            Административная панель MARKET X
          </h2>
          <p className="text-sm text-[#92918C]">
            Доступ к панели разрешён только авторизованным пользователям с подтверждённой ролью ADMIN.
          </p>
        </div>
      </div>
    );
  }

  if (currentUser.role !== 'ADMIN') {
    return (
      <div className="max-w-[760px] mx-auto px-6 py-12">
        <div className="bg-[#171717] border border-[#333333] p-8 space-y-4">
          <div className="flex items-center gap-2 text-[#C7A77A] text-xs font-mono-num">
            <ShieldAlert className="w-4 h-4" />
            ПРОВЕРКА АДМИНИСТРАТИВНОЙ РОЛИ (RBAC)
          </div>
          <h2 className="text-xl font-bold text-[#F1F0EC]">
            {adminBootstrapAvailable
              ? 'Первичная инициализация пароля администратора'
              : 'Подтверждение доступа администратора MARKET X'}
          </h2>
          <p className="text-xs text-[#92918C] leading-relaxed">
            {adminBootstrapAvailable
              ? 'Переменная ADMIN_PASSCODE ещё не задана. Задайте мастер-пароль администратора (не менее 6 символов): он будет защищённо хэширован через scrypt на сервере и закрепит за вашим профилем роль ADMIN.'
              : 'Введите серверный пароль администратора (ADMIN_PASSCODE или установленный мастер-пароль) для активации роли ADMIN.'}
          </p>
          <form onSubmit={handleElevateAdmin} className="flex gap-3 pt-2">
            <input
              type="password"
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder="Мастер-пароль администратора (мин. 6 символов)"
              required
              minLength={6}
              className="flex-1 bg-[#101010] border border-[#333333] px-4 py-2.5 text-sm text-[#F1F0EC]"
            />
            <button
              type="submit"
              className="px-6 py-2.5 bg-[#C7A77A] text-[#101010] text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              Подтвердить роль ADMIN
            </button>
          </form>
        </div>
      </div>
    );
  }

  const handleModerateProduct = async (
    productId: number,
    status: 'ACTIVE' | 'REJECTED' | 'ARCHIVED'
  ) => {
    try {
      await apiRequest(`/api/admin/products/${productId}/moderate`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          reason:
            status === 'ACTIVE'
              ? 'Проверено модератором MARKET X: соответствует правилам площадки'
              : 'Отклонено/архивировано модератором MARKET X',
        }),
      });
      onNotify(`Статус товара #${productId} изменён на ${status}`);
      await loadAdminOverview();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка модерации товара', true);
    }
  };

  const handleToggleUserBlock = async (u: any) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}/block`, {
        method: 'POST',
        body: JSON.stringify({
          isBlocked: !u.isBlocked,
          reason: !u.isBlocked
            ? 'Блокировка за нарушение регламента безопасности MARKET X'
            : 'Разблокировка профиля администратором',
        }),
      });
      onNotify(
        !u.isBlocked
          ? `Пользователь #${u.id} заблокирован`
          : `Пользователь #${u.id} разблокирован`
      );
      await loadAdminOverview();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка изменения статуса пользователя', true);
    }
  };

  const handleRefundOrder = async (orderId: number) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/refund`, {
        method: 'POST',
        body: JSON.stringify({
          reason: 'Возврат Telegram Stars (refundStarPayment) через админ-панель',
        }),
      });
      onNotify(`Выполнен возврат Stars по заказу #${orderId}`);
      await loadAdminOverview();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка возврата платежа', true);
    }
  };

  const handleResolveComplaint = async (
    complaintId: number,
    status: 'RESOLVED' | 'DISMISSED'
  ) => {
    try {
      await apiRequest(`/api/admin/complaints/${complaintId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          status,
          resolutionNote:
            status === 'RESOLVED'
              ? 'Меры приняты администрацией MARKET X'
              : 'Жалоба отклонена после проверки',
        }),
      });
      onNotify(`Жалоба #${complaintId} переведена в статус ${status}`);
      await loadAdminOverview();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка обработки жалобы', true);
    }
  };

  const handleUpdateSetting = async (key: string, value: string) => {
    try {
      await apiRequest('/api/admin/settings', {
        method: 'POST',
        body: JSON.stringify({
          key,
          value,
          reason: `Изменение параметра ${key} в админ-панели`,
        }),
      });
      onNotify(`Настройка ${key} обновлена`);
      await loadAdminOverview();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка сохранения настройки', true);
    }
  };

  const m = adminData?.metrics || {
    usersCount: 0,
    sellersCount: 0,
    productsCount: 0,
    pendingModerationCount: 0,
    ordersCount: 0,
    turnoverStars: 0,
    commissionsStars: 0,
    refundsStars: 0,
    refundsCount: 0,
  };

  const filteredUsers = (adminData?.users || []).filter((u: any) => {
    if (!userSearch.trim()) return true;
    const q = userSearch.toLowerCase();
    return (
      String(u.firstName || '').toLowerCase().includes(q) ||
      String(u.username || '').toLowerCase().includes(q) ||
      String(u.email || '').toLowerCase().includes(q) ||
      String(u.telegramId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#333333]">
        <div>
          <div className="text-xs text-[#C7A77A] font-mono-num">
            MARKET X ADMINISTRATION · VERIFIED ROLE: ADMIN
          </div>
          <h1 className="text-2xl font-bold text-[#F1F0EC] mt-1">
            Центр управления и модерации
          </h1>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'DASHBOARD', label: 'DASHBOARD' },
              { id: 'USERS', label: 'USERS' },
              { id: 'PRODUCTS', label: `PRODUCTS (${m.pendingModerationCount} мод.)` },
              { id: 'ORDERS', label: 'ORDERS' },
              { id: 'FINANCE', label: 'FINANCE' },
              { id: 'REPORTS', label: 'REPORTS' },
              { id: 'SETTINGS', label: 'SETTINGS' },
              { id: 'ADMIN_LOGS', label: 'ADMIN LOGS' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-2 text-xs font-semibold border cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === t.id
                  ? 'bg-[#C7A77A] text-[#101010] border-[#C7A77A]'
                  : 'bg-[#171717] text-[#F1F0EC] border-[#333333] hover:border-[#92918C]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading || !adminData ? (
        <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
          Загрузка административных регистров...
        </div>
      ) : (
        <>
          {/* 1. DASHBOARD */}
          {activeTab === 'DASHBOARD' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 font-mono-num">
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Пользователи / Продавцы</div>
                  <div className="text-2xl font-bold text-[#F1F0EC] mt-1">
                    {m.usersCount} / {m.sellersCount}
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Товары (Ожидают модерации)</div>
                  <div className="text-2xl font-bold text-[#F1F0EC] mt-1">
                    {m.productsCount} ({m.pendingModerationCount})
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Общий оборот (₽)</div>
                  <div className="text-2xl font-bold text-[#C7A77A] mt-1">
                    {m.turnoverStars.toLocaleString('ru-RU')} ₽
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Комиссии 2% / Возвраты</div>
                  <div className="text-2xl font-bold text-[#8FA58D] mt-1">
                    {m.commissionsStars} / {m.refundsStars} ₽
                  </div>
                </div>
              </div>

              {/* Volume Distribution Bar Chart */}
              <div className="bg-[#171717] border border-[#333333] p-6 space-y-4">
                <h3 className="text-sm font-bold text-[#F1F0EC]">
                  Структура распределения оборота Telegram Stars (₽)
                </h3>
                <div className="space-y-3 text-xs font-mono-num">
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-[#92918C]">Расчётная доля продавцов (98%)</span>
                      <span className="text-[#F1F0EC]">
                        {Math.max(0, m.turnoverStars - m.commissionsStars).toLocaleString('ru-RU')} ₽
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#101010] border border-[#333333]">
                      <div className="h-full bg-[#8FA58D] w-[98%]" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between mb-1">
                      <span className="text-[#92918C]">Комиссия площадки MARKET X (2%)</span>
                      <span className="text-[#C7A77A]">
                        {m.commissionsStars.toLocaleString('ru-RU')} ₽
                      </span>
                    </div>
                    <div className="h-2.5 bg-[#101010] border border-[#333333]">
                      <div className="h-full bg-[#C7A77A] w-[12%]" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. USERS */}
          {activeTab === 'USERS' && (
            <div className="space-y-4">
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Поиск по имени, username, Telegram ID или email..."
                className="w-full bg-[#171717] border border-[#333333] px-4 py-2.5 text-sm text-[#F1F0EC]"
              />
              <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs">
                {filteredUsers.map((u: any) => (
                  <div
                    key={u.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#F1F0EC]">
                        #{u.id} · {u.firstName} {u.username ? `(@${u.username})` : ''}
                      </div>
                      <div className="text-[#92918C] font-mono-num mt-0.5">
                        Роль: {u.role} · TG ID: {u.telegramId || '—'} · Email: {u.email || '—'} · Статус:{' '}
                        <span className={u.isBlocked ? 'text-[#C87575]' : 'text-[#8FA58D]'}>
                          {u.isBlocked ? 'ЗАБЛОКИРОВАН' : 'АКТИВЕН'}
                        </span>
                      </div>
                    </div>
                    {u.id !== currentUser.id && (
                      <button
                        onClick={() => handleToggleUserBlock(u)}
                        className={`px-3.5 py-1.5 border font-semibold cursor-pointer whitespace-nowrap ${
                          u.isBlocked
                            ? 'bg-[#202020] border-[#8FA58D] text-[#8FA58D]'
                            : 'bg-[#202020] border-[#C87575] text-[#C87575]'
                        }`}
                      >
                        {u.isBlocked ? 'Разблокировать' : 'Заблокировать'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 3. PRODUCTS MODERATION */}
          {activeTab === 'PRODUCTS' && (
            <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs">
              {adminData.products.map((p: any) => (
                <div
                  key={p.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#F1F0EC]">
                      #{p.id} · {p.title}
                    </div>
                    <div className="text-[#92918C] font-mono-num mt-0.5">
                      {p.game} · {p.priceStars} ₽ · Выдача: {p.deliveryMethod} · Статус:{' '}
                      <span
                        className={
                          p.status === 'ACTIVE'
                            ? 'text-[#8FA58D]'
                            : p.status === 'PENDING_MODERATION'
                              ? 'text-[#C7A77A]'
                              : 'text-[#C87575]'
                        }
                      >
                        {p.status}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => handleModerateProduct(p.id, 'ACTIVE')}
                      className="px-3 py-1.5 bg-[#202020] border border-[#8FA58D] text-[#8FA58D] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Одобрить
                    </button>
                    <button
                      onClick={() => handleModerateProduct(p.id, 'REJECTED')}
                      className="px-3 py-1.5 bg-[#202020] border border-[#C87575] text-[#C87575] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Ban className="w-3.5 h-3.5" /> Отклонить
                    </button>
                    <button
                      onClick={() => handleModerateProduct(p.id, 'ARCHIVED')}
                      className="px-3 py-1.5 bg-[#202020] border border-[#333333] text-[#92918C] cursor-pointer"
                    >
                      В архив
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 4. ORDERS & REFUND STAR PAYMENT */}
          {activeTab === 'ORDERS' && (
            <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs font-mono-num">
              {adminData.orders.length === 0 ? (
                <div className="p-8 text-[#92918C] font-sans">Заказов пока нет.</div>
              ) : (
                adminData.orders.map((o: any) => (
                  <div
                    key={o.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-bold text-[#F1F0EC]">
                        {o.orderNumber} · {o.totalStars} ₽ (Комиссия: {o.commissionStars} ₽)
                      </div>
                      <div className="text-[#92918C] mt-0.5">
                        Покупатель #{o.buyerId} · Продавец #{o.sellerId} · Статус: {o.status} · Выдача:{' '}
                        {o.deliveryStatus}
                      </div>
                    </div>
                    {(o.status === 'PAID' || o.status === 'DELIVERED') && (
                      <button
                        onClick={() => handleRefundOrder(o.id)}
                        className="px-3.5 py-1.5 bg-[#202020] border border-[#C87575] text-[#C87575] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Возврат (refundStarPayment)
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 5. FINANCE LEDGER */}
          {activeTab === 'FINANCE' && (
            <div className="bg-[#171717] border border-[#333333] p-6 space-y-4">
              <h3 className="text-base font-bold text-[#F1F0EC]">
                Общий финансовый журнал площадки (Комиссии 2% и проводки)
              </h3>
              {adminData.ledger.length === 0 ? (
                <div className="text-xs text-[#92918C]">
                  Финансовых проводок пока нет.
                </div>
              ) : (
                <div className="divide-y divide-[#333333] text-xs font-mono-num">
                  {adminData.ledger.map((l: any) => (
                    <div
                      key={l.id}
                      className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-2"
                    >
                      <div>
                        <div className="text-[#F1F0EC] font-semibold">
                          Проводка #{l.id} · Продавец #{l.sellerId} · {l.entryType} ({l.status})
                        </div>
                        <div className="text-[#92918C] font-sans">{l.note}</div>
                      </div>
                      <div className="text-right shrink-0">
                        Оборот: {l.grossStars} XTR · Комиссия: {l.commissionStars} XTR · Доля:{' '}
                        {l.netShareStars} XTR
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. REPORTS / COMPLAINTS */}
          {activeTab === 'REPORTS' && (
            <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs">
              {adminData.complaints.length === 0 ? (
                <div className="p-8 text-[#92918C]">Жалоб от пользователей нет.</div>
              ) : (
                adminData.complaints.map((c: any) => (
                  <div
                    key={c.id}
                    className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div>
                      <div className="text-sm font-semibold text-[#F1F0EC]">
                        Жалоба #{c.id} · {c.reason} · Статус: {c.status}
                      </div>
                      <div className="text-[#92918C] mt-0.5">{c.details}</div>
                    </div>
                    {c.status === 'OPEN' && (
                      <div className="flex gap-2 shrink-0">
                        <button
                          onClick={() => handleResolveComplaint(c.id, 'RESOLVED')}
                          className="px-3 py-1.5 bg-[#202020] border border-[#8FA58D] text-[#8FA58D] cursor-pointer"
                        >
                          Решено
                        </button>
                        <button
                          onClick={() => handleResolveComplaint(c.id, 'DISMISSED')}
                          className="px-3 py-1.5 bg-[#202020] border border-[#333333] text-[#92918C] cursor-pointer"
                        >
                          Отклонить
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* 7. SETTINGS */}
          {activeTab === 'SETTINGS' && (
            <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs">
              {adminData.settings.map((s: any) => (
                <div
                  key={s.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-[#F1F0EC] font-mono-num">
                      {s.key}
                    </div>
                    <div className="text-[#92918C]">{s.description}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      defaultValue={s.value}
                      onBlur={(e) => {
                        if (e.target.value !== s.value) {
                          handleUpdateSetting(s.key, e.target.value);
                        }
                      }}
                      className="bg-[#101010] border border-[#333333] px-3 py-1.5 text-xs font-mono-num text-[#C7A77A]"
                    />
                    <Settings className="w-4 h-4 text-[#92918C]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 8. ADMIN LOGS */}
          {activeTab === 'ADMIN_LOGS' && (
            <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333] text-xs font-mono-num">
              {adminData.logs.length === 0 ? (
                <div className="p-8 text-[#92918C] font-sans">Журнал действий пуст.</div>
              ) : (
                adminData.logs.map((log: any) => (
                  <div key={log.id} className="p-4 space-y-1">
                    <div className="flex justify-between text-[#F1F0EC]">
                      <span className="font-bold">
                        #{log.id} · {log.action} · Цель: {log.targetType} #{log.targetId}
                      </span>
                      <span className="text-[#92918C]">
                        {new Date(log.createdAt).toLocaleString('ru-RU')}
                      </span>
                    </div>
                    <div className="text-[#92918C] font-sans">
                      Администратор #{log.adminId} · Причина: {log.reason}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
