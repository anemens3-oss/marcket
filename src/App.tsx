import React, { useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  Heart,
  Search,
  ShoppingBag,
  Star,
  User,
  HelpCircle,
  ArrowRight,
  SlidersHorizontal,
  Plus,
  X,
} from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { apiRequest, setAuthTokenInMemory } from './lib/api.ts';
import {
  CatalogProduct,
  CategoryItem,
  NotificationItem,
  SellerSummary,
  UserProfile,
} from './types/marketplace.ts';
import { ResilientImage } from './components/ResilientImage.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { SellerCabinetView } from './components/SellerCabinetView.tsx';
import { AdminPanelView } from './components/AdminPanelView.tsx';
import { OrdersAndCartView } from './components/OrdersAndCartView.tsx';
import { CreateListingModal } from './components/CreateListingModal.tsx';

type NavPage =
  | 'HOME'
  | 'CATALOG'
  | 'PRODUCT_DETAIL'
  | 'ORDERS'
  | 'SELLER'
  | 'ADMIN';

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('HOME');
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [ordersInitialTab, setOrdersInitialTab] = useState<'CART' | 'ORDERS'>('ORDERS');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Auth & User State
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [cartIds, setCartIds] = useState<number[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [adminBootstrapAvailable, setAdminBootstrapAvailable] = useState(false);
  const [botConfigured, setBotConfigured] = useState(false);

  // Catalog & Storefront State
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [topSellers, setTopSellers] = useState<SellerSummary[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogProduct[]>([]);
  const [catalogTotal, setCatalogTotal] = useState(0);
  const [catalogTotalPages, setCatalogTotalPages] = useState(1);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGame, setSelectedGame] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('0');
  const [sortBy, setSortBy] = useState('new');
  const [page, setPage] = useState(1);
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  // Support Modal & Toast Notification
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportCategory, setSupportCategory] = useState('GENERAL');
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(
    null
  );

  const showToast = (msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  };

  // Initialize Telegram WebApp SDK if inside Telegram
  useEffect(() => {
    if (window.Telegram?.WebApp) {
      window.Telegram.WebApp.ready?.();
      window.Telegram.WebApp.expand?.();
    }
  }, []);

  const syncUserSession = async () => {
    try {
      const me = await apiRequest<{
        user: UserProfile;
        favoriteProductIds: number[];
        cartProductIds: number[];
        notifications: NotificationItem[];
        adminBootstrapAvailable: boolean;
      }>('/api/me');
      setCurrentUser(me.user);
      setFavoriteIds(me.favoriteProductIds || []);
      setCartIds(me.cartProductIds || []);
      setNotifications(me.notifications || []);
      setAdminBootstrapAvailable(Boolean(me.adminBootstrapAvailable));
    } catch {
      setCurrentUser(null);
      setFavoriteIds([]);
      setCartIds([]);
    }
  };

  const loadMeta = async () => {
    try {
      const data = await apiRequest<{
        categories: CategoryItem[];
        sellers: SellerSummary[];
        botConfigured: boolean;
      }>('/api/meta');
      setCategories(data.categories || []);
      setTopSellers(data.sellers || []);
      setBotConfigured(Boolean(data.botConfigured));
    } catch (err) {
      console.error('Meta error:', err);
    }
  };

  // Listen for Firebase Auth state, Telegram initData, or Preview Session
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const token = await fbUser.getIdToken();
        setAuthTokenInMemory(token);
      } else {
        setAuthTokenInMemory(null);
      }
      await syncUserSession();
    });
    return () => unsubscribe();
  }, []);

  // Load Metadata (Categories & Top Sellers)
  useEffect(() => {
    loadMeta();
  }, []);

  // Load Catalog whenever filters change
  const loadCatalog = async () => {
    setLoadingCatalog(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      if (selectedGame !== 'ALL') params.set('game', selectedGame);
      if (selectedCategory !== 'ALL') params.set('category', selectedCategory);
      if (minPrice) params.set('minPrice', minPrice);
      if (maxPrice) params.set('maxPrice', maxPrice);
      if (Number(minRating) > 0) params.set('minRating', minRating);
      params.set('sort', sortBy);
      params.set('page', String(page));
      params.set('limit', '9');

      const data = await apiRequest<{
        items: CatalogProduct[];
        pagination: { total: number; totalPages: number };
      }>(`/api/catalog?${params.toString()}`);

      setCatalogItems(data.items || []);
      setCatalogTotal(data.pagination?.total || 0);
      setCatalogTotalPages(data.pagination?.totalPages || 1);
    } catch (err: any) {
      showToast(err.message || 'Ошибка загрузки каталога', true);
    } finally {
      setLoadingCatalog(false);
    }
  };

  useEffect(() => {
    loadCatalog();
  }, [
    searchQuery,
    selectedGame,
    selectedCategory,
    minPrice,
    maxPrice,
    minRating,
    sortBy,
    page,
  ]);

  const handleLogin = async () => {
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await cred.user.getIdToken();
      setAuthTokenInMemory(token);
      await syncUserSession();
      showToast('Вы успешно авторизовались через Google OAuth');
    } catch {
      showToast('Не удалось выполнить вход через Google OAuth', true);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setAuthTokenInMemory(null);
    await syncUserSession();
    showToast('Сессия обновлена');
  };

  const handleOpenProduct = (id: number) => {
    setSelectedProductId(id);
    setActivePage('PRODUCT_DETAIL');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleFavorite = async (productId: number) => {
    try {
      const res = await apiRequest<{ favoriteProductIds: number[] }>(
        '/api/favorites/toggle',
        {
          method: 'POST',
          body: JSON.stringify({ productId }),
        }
      );
      setFavoriteIds(res.favoriteProductIds || []);
    } catch (err: any) {
      showToast(err.message || 'Ошибка избранного', true);
    }
  };

  const handleAddToCart = async (productId: number) => {
    try {
      const res = await apiRequest<{ cartProductIds: number[] }>(
        '/api/cart/add',
        {
          method: 'POST',
          body: JSON.stringify({ productId }),
        }
      );
      setCartIds(res.cartProductIds || []);
      showToast('Товар добавлен в корзину');
    } catch (err: any) {
      showToast(err.message || 'Не удалось добавить в корзину', true);
    }
  };

  const handleInstantBuy = async (productId: number) => {
    try {
      const res = await apiRequest<{
        order: any;
        invoiceUrl: string | null;
      }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({ productIds: [productId] }),
      });

      await syncUserSession();
      showToast(
        `Создан заказ ${res.order.orderNumber} (${res.order.totalStars.toLocaleString('ru-RU')} ₽)`
      );

      if (res.invoiceUrl && window.Telegram?.WebApp?.openInvoice) {
        window.Telegram.WebApp.openInvoice(res.invoiceUrl);
      }

      setOrdersInitialTab('ORDERS');
      setActivePage('ORDERS');
    } catch (err: any) {
      showToast(err.message || 'Ошибка создания заказа', true);
    }
  };

  const handleSendSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/support', {
        method: 'POST',
        body: JSON.stringify({
          category: supportCategory,
          subject: supportSubject,
          message: supportMessage,
        }),
      });
      setSupportSubject('');
      setSupportMessage('');
      setShowSupportModal(false);
      showToast('Обращение зарегистрировано в службе поддержки MARKET X');
    } catch (err: any) {
      showToast(err.message || 'Не удалось отправить обращение', true);
    }
  };

  const handleListingCreated = async (_newProductId: number) => {
    setShowCreateModal(false);
    setSelectedGame('ALL');
    setSelectedCategory('ALL');
    setSearchQuery('');
    setOnlyFavorites(false);
    setPage(1);
    await Promise.all([loadCatalog(), loadMeta(), syncUserSession()]);
    setActivePage('CATALOG');
  };

  const displayedItems = onlyFavorites
    ? catalogItems.filter((item) => favoriteIds.includes(item.id))
    : catalogItems;

  return (
    <div className="min-h-screen bg-[#101010] text-[#F1F0EC] flex flex-col">
      {/* STRICT 3-ZONE TOP BAR CONTRACT */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 bg-[#171717] border-b border-[#333333] sticky top-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <button
          onClick={() => setActivePage('HOME')}
          className="text-lg font-bold tracking-wider text-[#F1F0EC] font-display whitespace-nowrap shrink-0 cursor-pointer"
        >
          MARKET X
        </button>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#92918C]">
          <button
            onClick={() => setActivePage('HOME')}
            className={`hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'HOME'
                ? 'text-[#F1F0EC] underline underline-offset-8 decoration-[#C7A77A]'
                : ''
            }`}
          >
            Главная
          </button>
          <button
            onClick={() => setActivePage('CATALOG')}
            className={`hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'CATALOG'
                ? 'text-[#F1F0EC] underline underline-offset-8 decoration-[#C7A77A]'
                : ''
            }`}
          >
            Каталог ({catalogTotal})
          </button>
          <button
            onClick={() => {
              setOrdersInitialTab('ORDERS');
              setActivePage('ORDERS');
            }}
            className={`hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'ORDERS'
                ? 'text-[#F1F0EC] underline underline-offset-8 decoration-[#C7A77A]'
                : ''
            }`}
          >
            Заказы
          </button>
          <button
            onClick={() => setActivePage('SELLER')}
            className={`hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'SELLER'
                ? 'text-[#F1F0EC] underline underline-offset-8 decoration-[#C7A77A]'
                : ''
            }`}
          >
            Продавцам
          </button>
          <button
            onClick={() => setActivePage('ADMIN')}
            className={`hover:text-[#F1F0EC] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePage === 'ADMIN'
                ? 'text-[#F1F0EC] underline underline-offset-8 decoration-[#C7A77A]'
                : ''
            }`}
          >
            Админ-панель
          </button>
        </nav>

        {/* Zone 3: 1 primary action ("+ Создать объявление") */}
        <div className="flex items-center shrink-0">
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 text-xs font-bold bg-[#C7A77A] text-[#101010] hover:bg-[#d4b78c] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Создать объявление
          </button>
        </div>
      </header>

      {/* WORKSPACE UTILITY TOOLBAR (Search, Favorites, Cart, Profile, Mobile Nav) */}
      <div className="bg-[#171717]/80 border-b border-[#333333]">
        <div className="max-w-[1200px] mx-auto px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          {/* Search Input */}
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-[#92918C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
                if (activePage !== 'CATALOG' && activePage !== 'HOME') {
                  setActivePage('CATALOG');
                }
              }}
              placeholder="Поиск объявлений по названию или описанию..."
              className="w-full bg-[#101010] border border-[#333333] pl-9 pr-4 py-1.5 text-xs text-[#F1F0EC] placeholder-[#92918C] focus:outline-none focus:border-[#C7A77A]"
            />
          </div>

          {/* Utility Actions */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-3 py-1.5 bg-[#202020] border border-[#C7A77A] text-[#C7A77A] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" /> + Создать объявление
            </button>

            <button
              onClick={() => {
                setOnlyFavorites(!onlyFavorites);
                if (activePage !== 'CATALOG' && activePage !== 'HOME') {
                  setActivePage('CATALOG');
                }
              }}
              className={`px-3 py-1.5 border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                onlyFavorites
                  ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                  : 'bg-[#101010] border-[#333333] text-[#F1F0EC] hover:border-[#92918C]'
              }`}
            >
              <Heart className="w-3.5 h-3.5" /> Избранное ({favoriteIds.length})
            </button>

            <button
              onClick={() => {
                setOrdersInitialTab('CART');
                setActivePage('ORDERS');
              }}
              className="px-3 py-1.5 bg-[#101010] border border-[#333333] text-[#F1F0EC] hover:border-[#C7A77A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-[#C7A77A]" /> Корзина ({cartIds.length})
            </button>

            <button
              onClick={() => setShowSupportModal(true)}
              className="px-3 py-1.5 bg-[#101010] border border-[#333333] text-[#92918C] hover:text-[#F1F0EC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Поддержка
            </button>

            {currentUser?.email ? (
              <button
                onClick={handleLogout}
                className="px-3 py-1.5 bg-[#101010] border border-[#333333] text-[#92918C] hover:text-[#C87575] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5" /> {currentUser.firstName} (Выйти)
              </button>
            ) : (
              <button
                onClick={handleLogin}
                className="px-3 py-1.5 bg-[#101010] border border-[#333333] text-[#92918C] hover:text-[#F1F0EC] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <User className="w-3.5 h-3.5" /> Google Вход
              </button>
            )}
          </div>

          {/* Mobile Page Selector */}
          <div className="flex md:hidden w-full gap-1.5 overflow-x-auto pt-1">
            {(
              [
                { id: 'HOME', label: 'Главная' },
                { id: 'CATALOG', label: `Каталог (${catalogTotal})` },
                { id: 'ORDERS', label: 'Заказы' },
                { id: 'SELLER', label: 'Продавцам' },
                { id: 'ADMIN', label: 'Админ' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setActivePage(m.id)}
                className={`px-3 py-1.5 text-xs font-medium border whitespace-nowrap shrink-0 ${
                  activePage === m.id
                    ? 'bg-[#C7A77A] text-[#101010] border-[#C7A77A]'
                    : 'bg-[#101010] text-[#92918C] border-[#333333]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Create Listing Modal */}
      <CreateListingModal
        isOpen={showCreateModal}
        categories={categories}
        onClose={() => setShowCreateModal(false)}
        onCreated={handleListingCreated}
        onNotify={showToast}
      />

      {/* Toast Banner */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 max-w-md bg-[#202020] border border-[#C7A77A] px-5 py-3.5 shadow-2xl flex items-center justify-between gap-4">
          <span
            className={`text-xs font-medium ${
              toast.isError ? 'text-[#C87575]' : 'text-[#F1F0EC]'
            }`}
          >
            {toast.msg}
          </span>
          <button
            onClick={() => setToast(null)}
            className="text-[#92918C] hover:text-[#F1F0EC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* MAIN PAGE CONTENT */}
      <main className="flex-1">
        {/* 1. HOME PAGE (Storefront Hero + Featured Collection + Verified Sellers) */}
        {activePage === 'HOME' && (
          <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-14">
            {/* Hero Split Showcase */}
            <section className="grid grid-cols-1 lg:grid-cols-12 bg-[#171717] border border-[#333333] items-stretch">
              <div className="lg:col-span-6 p-8 lg:p-10 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="text-xs text-[#92918C] font-mono-num">
                    TELEGRAM MINI APP MARKETPLACE · ЦЕНЫ В РУБЛЯХ (₽)
                  </div>
                  <h1 className="text-3xl lg:text-4xl font-bold text-[#F1F0EC] leading-tight">
                    Маркетплейс цифровых игровых товаров MARKET X
                  </h1>
                  <p className="text-sm text-[#92918C] leading-relaxed max-w-xl">
                    Покупайте и продавайте скины CS2, предметы Dota 2, лицензионные ключи и игровые дополнения. Разместите собственное объявление с фото, названием, описанием и ценой в рублях — оно сразу появится в общем Каталоге.
                  </p>
                </div>

                <div className="space-y-5 pt-4 border-t border-[#333333]">
                  <div className="flex items-baseline justify-between font-mono-num">
                    <div>
                      <div className="text-xs text-[#92918C]">Активных объявлений в продаже</div>
                      <div className="text-2xl font-bold text-[#C7A77A]">
                        {catalogTotal} шт.
                      </div>
                    </div>
                    <div className="text-right text-xs text-[#92918C]">
                      <div>Валюта расчётов: Рубли (₽)</div>
                      <div>Комиссия площадки: 2%</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={() => setShowCreateModal(true)}
                      className="px-6 py-3 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" /> Создать объявление
                    </button>
                    <button
                      onClick={() => setActivePage('CATALOG')}
                      className="px-6 py-3 bg-[#202020] border border-[#333333] text-[#F1F0EC] text-xs font-semibold hover:border-[#C7A77A] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Перейти в каталог <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-6 bg-[#101010] border-t lg:border-t-0 lg:border-l border-[#333333] overflow-hidden">
                <ResilientImage
                  src="/src/assets/images/hero_karambit_obsidian_1796561230451.jpg"
                  alt="MARKET X — Цифровые игровые товары"
                  game="CS2"
                  className="w-full h-full min-h-[300px] lg:h-full object-cover"
                />
              </div>
            </section>

            {/* Popular Games & Categories Filter Bar */}
            <section className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-[#F1F0EC]">
                    Объявления в продаже ({catalogTotal})
                  </h2>
                  <p className="text-xs text-[#92918C] mt-0.5">
                    Свежие товары, размещённые пользователями MARKET X
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {['ALL', 'CS2', 'Dota 2', 'Digital', 'Rust', 'DLC'].map((g) => (
                    <button
                      key={g}
                      onClick={() => {
                        setSelectedGame(g);
                        setPage(1);
                      }}
                      className={`px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selectedGame === g
                          ? 'bg-[#C7A77A] text-[#101010] border-[#C7A77A]'
                          : 'bg-[#171717] text-[#F1F0EC] border-[#333333] hover:border-[#92918C]'
                      }`}
                    >
                      {g === 'ALL' ? 'Все дисциплины' : g}
                    </button>
                  ))}
                </div>
              </div>

              {/* Product Grid or First-Entry Empty State */}
              {loadingCatalog ? (
                <div className="bg-[#171717] border border-[#333333] p-12 text-center text-sm text-[#92918C]">
                  Загрузка витрины MARKET X...
                </div>
              ) : displayedItems.length === 0 ? (
                <div className="bg-[#171717] border border-[#333333] p-12 text-center space-y-4">
                  <div className="text-base font-bold text-[#F1F0EC]">
                    Сейчас товаров в продаже нет
                  </div>
                  <p className="text-xs text-[#92918C] max-w-md mx-auto leading-relaxed">
                    Создайте первое объявление: загрузите фото, укажите название, описание и цену в рублях (₽) — оно сразу появится на витрине и в Каталоге.
                  </p>
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className="px-6 py-3 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" /> Создать объявление
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {displayedItems.slice(0, 6).map((item) => {
                    const isFav = favoriteIds.includes(item.id);
                    return (
                      <article
                        key={item.id}
                        className="bg-[#202020] border border-[#333333] hover:border-[#C7A77A] transition-transform duration-150 hover:-translate-y-0.5 flex flex-col"
                      >
                        <div
                          onClick={() => handleOpenProduct(item.id)}
                          className="aspect-[4/3] w-full bg-[#171717] overflow-hidden cursor-pointer"
                        >
                          <ResilientImage
                            src={item.coverUrl}
                            alt={item.title}
                            game={item.game}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                          <div>
                            <div className="flex items-center justify-between text-xs text-[#92918C] mb-1.5">
                              <span>
                                {item.game} · {item.categoryName}
                              </span>
                              <span className="font-mono-num text-[#C7A77A]">
                                ★ {item.sellerRating.toFixed(2)}
                              </span>
                            </div>

                            <h3
                              onClick={() => handleOpenProduct(item.id)}
                              className="text-base font-semibold text-[#F1F0EC] hover:text-[#C7A77A] cursor-pointer line-clamp-1"
                            >
                              {item.title}
                            </h3>

                            <p className="text-xs text-[#92918C] mt-1 line-clamp-2">
                              {item.description}
                            </p>
                          </div>

                          <div className="pt-4 border-t border-[#333333] flex items-center justify-between gap-2">
                            <div className="text-base font-bold font-mono-num text-[#C7A77A]">
                              {item.priceStars.toLocaleString('ru-RU')} ₽
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => handleToggleFavorite(item.id)}
                                className={`p-2 border transition-colors cursor-pointer ${
                                  isFav
                                    ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                                    : 'bg-[#171717] border-[#333333] text-[#92918C] hover:text-[#F1F0EC]'
                                }`}
                                title="В избранное"
                              >
                                <Heart
                                  className={`w-3.5 h-3.5 ${
                                    isFav ? 'fill-[#C7A77A]' : ''
                                  }`}
                                />
                              </button>
                              <button
                                onClick={() => handleAddToCart(item.id)}
                                className="px-3.5 py-2 bg-[#171717] border border-[#333333] text-xs font-semibold text-[#F1F0EC] hover:border-[#C7A77A] transition-colors cursor-pointer whitespace-nowrap"
                              >
                                В корзину
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Popular Verified Sellers Section */}
            {topSellers.length > 0 && (
              <section className="pt-8 border-t border-[#333333] space-y-6">
                <div className="flex items-baseline justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-[#F1F0EC]">
                      Активные продавцы площадки
                    </h2>
                    <p className="text-xs text-[#92918C] mt-0.5">
                      Пользователи, разместившие объявления на MARKET X
                    </p>
                  </div>
                  <button
                    onClick={() => setActivePage('SELLER')}
                    className="text-xs text-[#C7A77A] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Открыть кабинет продавца →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {topSellers.map((seller) => (
                    <div
                      key={seller.id}
                      className="bg-[#171717] border border-[#333333] p-6 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div className="text-base font-bold text-[#F1F0EC]">
                          {seller.displayName}
                        </div>
                        <div className="text-xs font-mono-num text-[#C7A77A] flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 fill-[#C7A77A]" />
                          {(seller.rating / 100).toFixed(2)}
                        </div>
                      </div>
                      <p className="text-xs text-[#92918C] leading-relaxed line-clamp-2">
                        {seller.bio}
                      </p>
                      <div className="pt-3 border-t border-[#333333] text-xs text-[#92918C] font-mono-num">
                        Продаж: {seller.totalSalesCount} · Отзывов: {seller.reviewsCount} · Оборот:{' '}
                        {seller.totalGrossStars.toLocaleString('ru-RU')} ₽
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}

        {/* 2. FULL CATALOG PAGE WITH FILTERS, SORTING & PAGINATION */}
        {activePage === 'CATALOG' && (
          <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#333333]">
              <div>
                <div className="text-xs text-[#92918C] font-mono-num">
                  КАТАЛОГ ОБЪЯВЛЕНИЙ · ВСЕГО В ПРОДАЖЕ: {catalogTotal}
                </div>
                <h1 className="text-2xl font-bold text-[#F1F0EC] mt-1">
                  Каталог товаров
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="px-4 py-2 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Создать объявление
                </button>
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="w-4 h-4 text-[#92918C]" />
                  <select
                    value={sortBy}
                    onChange={(e) => {
                      setSortBy(e.target.value);
                      setPage(1);
                    }}
                    className="bg-[#171717] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                  >
                    <option value="new">Новые объявления</option>
                    <option value="popular">Популярные</option>
                    <option value="price_asc">Дешёвые (по возрастанию ₽)</option>
                    <option value="price_desc">Дорогие (по убыванию ₽)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Filter Matrix */}
            <div className="bg-[#171717] border border-[#333333] p-5 grid grid-cols-1 md:grid-cols-5 gap-4">
              <div>
                <label className="block text-xs text-[#92918C] mb-1">Игра</label>
                <select
                  value={selectedGame}
                  onChange={(e) => {
                    setSelectedGame(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                >
                  <option value="ALL">Все игры</option>
                  <option value="CS2">CS2</option>
                  <option value="Dota 2">Dota 2</option>
                  <option value="Rust">Rust</option>
                  <option value="Digital">Цифровые товары</option>
                  <option value="DLC">DLC</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Категория
                </label>
                <select
                  value={selectedCategory}
                  onChange={(e) => {
                    setSelectedCategory(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                >
                  <option value="ALL">Все категории</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Мин. цена (₽)
                </label>
                <input
                  type="number"
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="От 0 ₽"
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs font-mono-num text-[#F1F0EC]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Макс. цена (₽)
                </label>
                <input
                  type="number"
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="До 1 000 000 ₽"
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs font-mono-num text-[#F1F0EC]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Рейтинг продавца
                </label>
                <select
                  value={minRating}
                  onChange={(e) => {
                    setMinRating(e.target.value);
                    setPage(1);
                  }}
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                >
                  <option value="0">Любой рейтинг</option>
                  <option value="4.5">★ 4.50 и выше</option>
                  <option value="4.8">★ 4.80 и выше</option>
                  <option value="4.95">★ 4.95 и выше</option>
                </select>
              </div>
            </div>

            {/* Catalog Grid */}
            {loadingCatalog ? (
              <div className="bg-[#171717] border border-[#333333] p-12 text-center text-sm text-[#92918C]">
                Загрузка каталога...
              </div>
            ) : displayedItems.length === 0 ? (
              <div className="bg-[#171717] border border-[#333333] p-12 text-center space-y-4">
                <div className="text-base font-bold text-[#F1F0EC]">
                  В каталоге пока нет товаров в продаже
                </div>
                <p className="text-xs text-[#92918C] max-w-md mx-auto">
                  Нажмите «Создать объявление», чтобы загрузить фото, указать название, описание и цену в рублях (₽).
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    onClick={() => setShowCreateModal(true)}
                    className="px-5 py-2.5 bg-[#C7A77A] text-[#101010] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Создать объявление
                  </button>
                  {(searchQuery || selectedGame !== 'ALL' || selectedCategory !== 'ALL' || minPrice || maxPrice || onlyFavorites) && (
                    <button
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedGame('ALL');
                        setSelectedCategory('ALL');
                        setMinPrice('');
                        setMaxPrice('');
                        setMinRating('0');
                        setOnlyFavorites(false);
                        setPage(1);
                      }}
                      className="px-4 py-2.5 bg-[#202020] border border-[#333333] text-[#F1F0EC] text-xs font-semibold cursor-pointer"
                    >
                      Сбросить фильтры
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {displayedItems.map((item) => {
                  const isFav = favoriteIds.includes(item.id);
                  return (
                    <article
                      key={item.id}
                      className="bg-[#202020] border border-[#333333] hover:border-[#C7A77A] transition-colors flex flex-col"
                    >
                      <div
                        onClick={() => handleOpenProduct(item.id)}
                        className="aspect-[4/3] w-full bg-[#171717] overflow-hidden cursor-pointer"
                      >
                        <ResilientImage
                          src={item.coverUrl}
                          alt={item.title}
                          game={item.game}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                        <div>
                          <div className="flex items-center justify-between text-xs text-[#92918C] mb-1.5">
                            <span>
                              {item.game} · {item.categoryName}
                            </span>
                            <span className="font-mono-num text-[#C7A77A]">
                              ★ {item.sellerRating.toFixed(2)}
                            </span>
                          </div>
                          <h3
                            onClick={() => handleOpenProduct(item.id)}
                            className="text-base font-semibold text-[#F1F0EC] hover:text-[#C7A77A] cursor-pointer line-clamp-1"
                          >
                            {item.title}
                          </h3>
                          <p className="text-xs text-[#92918C] mt-1 line-clamp-2">
                            {item.description}
                          </p>
                        </div>

                        <div className="pt-4 border-t border-[#333333] flex items-center justify-between">
                          <span className="text-base font-bold font-mono-num text-[#C7A77A]">
                            {item.priceStars.toLocaleString('ru-RU')} ₽
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => handleToggleFavorite(item.id)}
                              className={`p-2 border cursor-pointer ${
                                isFav
                                  ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                                  : 'bg-[#171717] border-[#333333] text-[#92918C]'
                              }`}
                            >
                              <Heart
                                className={`w-3.5 h-3.5 ${
                                  isFav ? 'fill-[#C7A77A]' : ''
                                }`}
                              />
                            </button>
                            <button
                              onClick={() => handleOpenProduct(item.id)}
                              className="px-3.5 py-2 bg-[#C7A77A] text-[#101010] text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              Подробнее
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {catalogTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 bg-[#171717] border border-[#333333] text-xs text-[#F1F0EC] disabled:opacity-40 cursor-pointer"
                >
                  ← Предыдущая
                </button>
                <span className="text-xs font-mono-num text-[#92918C] px-3">
                  Страница {page} из {catalogTotalPages}
                </span>
                <button
                  disabled={page >= catalogTotalPages}
                  onClick={() => setPage((p) => Math.min(catalogTotalPages, p + 1))}
                  className="px-4 py-2 bg-[#171717] border border-[#333333] text-xs text-[#F1F0EC] disabled:opacity-40 cursor-pointer"
                >
                  Следующая →
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. PRODUCT DETAIL PAGE */}
        {activePage === 'PRODUCT_DETAIL' && selectedProductId && (
          <ProductDetailView
            productId={selectedProductId}
            currentUser={currentUser}
            favoriteIds={favoriteIds}
            onBack={() => setActivePage('CATALOG')}
            onSelectProduct={handleOpenProduct}
            onToggleFavorite={handleToggleFavorite}
            onAddToCart={handleAddToCart}
            onInstantBuy={handleInstantBuy}
            onNotify={showToast}
          />
        )}

        {/* 4. CART & ORDERS VIEW */}
        {activePage === 'ORDERS' && (
          <OrdersAndCartView
            currentUser={currentUser}
            botConfigured={botConfigured}
            initialSubTab={ordersInitialTab}
            onCartChanged={syncUserSession}
            onSelectProduct={handleOpenProduct}
            onNotify={showToast}
          />
        )}

        {/* 5. SELLER CABINET VIEW */}
        {activePage === 'SELLER' && (
          <SellerCabinetView
            currentUser={currentUser}
            categories={categories}
            onNotify={showToast}
            onSelectProduct={handleOpenProduct}
          />
        )}

        {/* 6. ADMIN PANEL VIEW */}
        {activePage === 'ADMIN' && (
          <AdminPanelView
            currentUser={currentUser}
            adminBootstrapAvailable={adminBootstrapAvailable}
            onUserUpdated={syncUserSession}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Support Modal */}
      {showSupportModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="bg-[#171717] border border-[#333333] max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#333333]">
              <h3 className="text-base font-bold text-[#F1F0EC]">
                Обращение в службу поддержки MARKET X
              </h3>
              <button
                onClick={() => setShowSupportModal(false)}
                className="text-[#92918C] hover:text-[#F1F0EC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSendSupportTicket} className="space-y-4">
              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Категория вопроса
                </label>
                <select
                  value={supportCategory}
                  onChange={(e) => setSupportCategory(e.target.value)}
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                >
                  <option value="GENERAL">Общий вопрос (/support)</option>
                  <option value="PAYMENT">Оплата и возврат (/paysupport)</option>
                  <option value="DELIVERY">Выдача цифрового товара</option>
                  <option value="SELLER_DISPUTE">Спор по заказу</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Тема обращения
                </label>
                <input
                  type="text"
                  required
                  value={supportSubject}
                  onChange={(e) => setSupportSubject(e.target.value)}
                  placeholder="Укажите номер заказа MX-... или тему"
                  className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#92918C] mb-1">
                  Описание ситуации
                </label>
                <textarea
                  rows={3}
                  required
                  value={supportMessage}
                  onChange={(e) => setSupportMessage(e.target.value)}
                  placeholder="Подробно опишите ваш вопрос..."
                  className="w-full bg-[#101010] border border-[#333333] p-3 text-xs text-[#F1F0EC]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSupportModal(false)}
                  className="px-4 py-2 bg-[#202020] border border-[#333333] text-xs text-[#92918C] cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-[#C7A77A] text-[#101010] text-xs font-semibold cursor-pointer"
                >
                  Отправить тикет
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Clean Industrial Footer */}
      <footer className="bg-[#171717] border-t border-[#333333] mt-16">
        <div className="max-w-[1200px] mx-auto px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 text-xs text-[#92918C]">
          <div>
            <span className="font-bold text-[#F1F0EC]">MARKET X</span> · Маркетплейс цифровых игровых товаров в Telegram Mini App. Все цены указаны в рублях (₽), комиссия площадки 2%.
          </div>
          <div className="flex flex-wrap gap-6">
            <button
              onClick={() => setShowCreateModal(true)}
              className="text-[#C7A77A] hover:underline cursor-pointer"
            >
              + Создать объявление
            </button>
            <button
              onClick={() => setActivePage('CATALOG')}
              className="hover:text-[#F1F0EC] cursor-pointer"
            >
              Каталог
            </button>
            <button
              onClick={() => setActivePage('SELLER')}
              className="hover:text-[#F1F0EC] cursor-pointer"
            >
              Кабинет продавца
            </button>
            <button
              onClick={() => setShowSupportModal(true)}
              className="hover:text-[#F1F0EC] cursor-pointer"
            >
              Поддержка (/support · /paysupport)
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
