import React, { useEffect, useState } from 'react';
import { Eye, Plus, FileText, ShieldCheck } from 'lucide-react';
import { CategoryItem, UserProfile } from '../types/marketplace.ts';
import { apiRequest } from '../lib/api.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface SellerCabinetViewProps {
  currentUser: UserProfile | null;
  categories: CategoryItem[];
  onNotify: (msg: string, isError?: boolean) => void;
  onSelectProduct: (id: number) => void;
}

const PRESET_COVERS = [
  {
    label: 'Karambit Obsidian Carbon',
    url: '/src/assets/images/hero_karambit_obsidian_1796561230451.jpg',
  },
  {
    label: 'AWP Graphite Relic',
    url: '/src/assets/images/cs2_awp_graphite_relic_1796561231148.jpg',
  },
  {
    label: 'M4A1-S Brushed Titanium',
    url: '/src/assets/images/cs2_m4a1_brushed_titanium_1796561232966.jpg',
  },
  {
    label: 'Dota 2 Aegis Cast-Bronze',
    url: '/src/assets/images/dota2_aegis_bronze_artifact_1796561232974.jpg',
  },
  {
    label: 'Stealth Carbon Gloves',
    url: '/src/assets/images/cs2_gloves_stealth_weave_1796561234205.jpg',
  },
  {
    label: 'FORGECRYPT Hardware Token',
    url: '/src/assets/images/digital_pass_vault_key_1796561233568.jpg',
  },
];

export const SellerCabinetView: React.FC<SellerCabinetViewProps> = ({
  currentUser,
  categories,
  onNotify,
  onSelectProduct,
}) => {
  const [activeTab, setActiveTab] = useState<
    'OVERVIEW' | 'MY_PRODUCTS' | 'CREATE_PRODUCT' | 'MY_SALES' | 'FINANCE'
  >('OVERVIEW');
  const [productFilter, setProductFilter] = useState<string>('ALL');
  const [salesFilter, setSalesFilter] = useState<string>('ALL');
  const [cabinetData, setCabinetData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Onboarding fields
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');

  // Product creation fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 1);
  const [game, setGame] = useState('CS2');
  const [priceStars, setPriceStars] = useState('1200');
  const [coverUrl, setCoverUrl] = useState(PRESET_COVERS[2].url);
  const [specWear, setSpecWear] = useState('Factory New (0.012)');
  const [specRarity, setSpecRarity] = useState('Covert / Коллекционный');
  const [format, setFormat] = useState('Steam Trade / Лицензионный ключ');
  const [licenseType, setLicenseType] = useState('Полная передача прав');
  const [deliveryMethod, setDeliveryMethod] = useState<'KEY' | 'FILE' | 'LINK' | 'MANUAL'>('KEY');
  const [purchaseTerms, setPurchaseTerms] = useState(
    'Передача осуществляется в полном соответствии с правилами игровой платформы после подтверждения оплаты.'
  );
  const [secretPayload, setSecretPayload] = useState('');
  const [showPreview, setShowPreview] = useState(false);

  const loadCabinet = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const data = await apiRequest('/api/seller/cabinet');
      setCabinetData(data);
      if (data.profile) {
        setDisplayName(data.profile.displayName);
        setBio(data.profile.bio);
      } else {
        setDisplayName(currentUser.username || currentUser.firstName);
      }
    } catch (err: any) {
      onNotify(err.message || 'Ошибка загрузки кабинета продавца', true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCabinet();
  }, [currentUser]);

  if (!currentUser) {
    return (
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <div className="bg-[#171717] border border-[#333333] p-8">
          <h2 className="text-xl font-bold text-[#F1F0EC] mb-2">
            Кабинет продавца MARKET X
          </h2>
          <p className="text-sm text-[#92918C]">
            Авторизуйтесь через Telegram Mini App или Google Sign-In в верхней панели, чтобы открыть кабинет продавца, публиковать товары и вести учёт продаж.
          </p>
        </div>
      </div>
    );
  }

  const handleActivateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/seller/become', {
        method: 'POST',
        body: JSON.stringify({ displayName, bio }),
      });
      onNotify('Профиль продавца MARKET X сохранён');
      await loadCabinet();
    } catch (err: any) {
      onNotify(err.message || 'Ошибка сохранения профиля продавца', true);
    }
  };

  const handleCreateProduct = async (isDraft: boolean) => {
    try {
      await apiRequest('/api/seller/products', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          categoryId,
          game,
          priceStars: Number(priceStars),
          coverUrl,
          specsJson: {
            Состояние: specWear,
            Классификация: specRarity,
          },
          format,
          licenseType,
          deliveryMethod,
          purchaseTerms,
          secretPayload,
          isDraft,
        }),
      });
      onNotify(
        isDraft
          ? 'Товар сохранён в черновики'
          : 'Товар отправлен на модерацию MARKET X'
      );
      setTitle('');
      setDescription('');
      setSecretPayload('');
      setShowPreview(false);
      setActiveTab('MY_PRODUCTS');
      await loadCabinet();
    } catch (err: any) {
      onNotify(err.message || 'Не удалось сохранить товар', true);
    }
  };

  const overview = cabinetData?.overview || {
    totalViews: 0,
    totalSalesCount: 0,
    paidOrdersCount: 0,
    grossStars: 0,
    commissionStars: 0,
    netShareStars: 0,
  };

  const allProducts: any[] = cabinetData?.products || [];
  const filteredProducts =
    productFilter === 'ALL'
      ? allProducts
      : allProducts.filter((p) => p.status === productFilter);

  const allSales: any[] = cabinetData?.sales || [];
  const filteredSales =
    salesFilter === 'ALL'
      ? allSales
      : allSales.filter((s) => s.status === salesFilter);

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-8">
      {/* Header & Section Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-[#333333]">
        <div>
          <div className="text-xs text-[#92918C] font-mono-num">
            SELLER SYSTEM · КОМИССИЯ ПЛОЩАДКИ 2% · ₽ LEDGER
          </div>
          <h1 className="text-2xl font-bold text-[#F1F0EC] mt-1">
            Кабинет продавца {cabinetData?.profile?.displayName || currentUser.firstName}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'OVERVIEW', label: 'OVERVIEW' },
              { id: 'MY_PRODUCTS', label: `MY PRODUCTS (${allProducts.length})` },
              { id: 'MY_SALES', label: `MY SALES (${allSales.length})` },
              { id: 'FINANCE', label: 'FINANCE & LEDGER' },
              { id: 'CREATE_PRODUCT', label: '+ СОЗДАТЬ ТОВАР' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-4 py-2 text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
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

      {loading ? (
        <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
          Загрузка данных продавца...
        </div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {activeTab === 'OVERVIEW' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Просмотры</div>
                  <div className="text-2xl font-bold font-mono-num text-[#F1F0EC] mt-1">
                    {overview.totalViews.toLocaleString('ru-RU')}
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Продажи</div>
                  <div className="text-2xl font-bold font-mono-num text-[#F1F0EC] mt-1">
                    {overview.totalSalesCount}
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Оплаченные заказы</div>
                  <div className="text-2xl font-bold font-mono-num text-[#8FA58D] mt-1">
                    {overview.paidOrdersCount}
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Валовая выручка</div>
                  <div className="text-2xl font-bold font-mono-num text-[#F1F0EC] mt-1">
                    {overview.grossStars.toLocaleString('ru-RU')} ₽
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Комиссия (2%)</div>
                  <div className="text-2xl font-bold font-mono-num text-[#C7A77A] mt-1">
                    {overview.commissionStars.toLocaleString('ru-RU')} ₽
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-4">
                  <div className="text-xs text-[#92918C]">Расчётная доля (98%)</div>
                  <div className="text-2xl font-bold font-mono-num text-[#8FA58D] mt-1">
                    {overview.netShareStars.toLocaleString('ru-RU')} ₽
                  </div>
                </div>
              </div>

              {/*Seller Profile Form */}
              <form
                onSubmit={handleActivateProfile}
                className="bg-[#171717] border border-[#333333] p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-[#F1F0EC]">
                    Профиль магазина продавца
                  </h2>
                  <span className="text-xs text-[#8FA58D] flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4" /> Верифицирован через Telegram / OAuth
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-[#92918C] mb-1">
                      Отображаемое имя магазина
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      required
                      className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-sm text-[#F1F0EC]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-[#92918C] mb-1">
                      Специализация и гарантии продавца
                    </label>
                    <input
                      type="text"
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-sm text-[#F1F0EC]"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-[#92918C]">
                    Любой пользователь Telegram может размещать разрешённые цифровые товары.
                  </span>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#C7A77A] text-[#101010] text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Сохранить профиль продавца
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 2. MY PRODUCTS */}
          {activeTab === 'MY_PRODUCTS' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  {[
                    { id: 'ALL', label: 'Все товары' },
                    { id: 'ACTIVE', label: 'Активные' },
                    { id: 'DRAFT', label: 'Черновики' },
                    { id: 'PENDING_MODERATION', label: 'На модерации' },
                    { id: 'REJECTED', label: 'Отклонённые' },
                    { id: 'ARCHIVED', label: 'Архив' },
                  ].map((f) => (
                    <button
                      key={f.id}
                      onClick={() => setProductFilter(f.id)}
                      className={`px-3 py-1.5 text-xs font-medium border cursor-pointer whitespace-nowrap ${
                        productFilter === f.id
                          ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                          : 'bg-[#171717] border-[#333333] text-[#92918C] hover:text-[#F1F0EC]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setActiveTab('CREATE_PRODUCT')}
                  className="px-4 py-2 bg-[#C7A77A] text-[#101010] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" /> Добавить товар
                </button>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
                  В выбранной категории нет товаров. Нажмите «+ СОЗДАТЬ ТОВАР» для размещения нового цифрового предмета.
                </div>
              ) : (
                <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333]">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4">
                        <div className="w-20 h-14 bg-[#101010] border border-[#333333] shrink-0 overflow-hidden">
                          <ResilientImage
                            src={p.coverUrl}
                            alt={p.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <div className="text-xs text-[#92918C] font-mono-num">
                            <span>{p.game}</span>
                            <span className="mx-1.5">·</span>
                            <span>{p.categoryName}</span>
                            <span className="mx-1.5">·</span>
                            <span>Выдача: {p.deliveryMethod}</span>
                            <span className="mx-1.5">·</span>
                            <span
                              className={
                                p.status === 'ACTIVE'
                                  ? 'text-[#8FA58D]'
                                  : p.status === 'REJECTED'
                                    ? 'text-[#C87575]'
                                    : 'text-[#C7A77A]'
                              }
                            >
                              Статус: {p.status}
                            </span>
                          </div>
                          <div className="text-sm font-semibold text-[#F1F0EC] mt-0.5">
                            {p.title}
                          </div>
                          {p.moderationNote && (
                            <div className="text-xs text-[#92918C] mt-1">
                              Заметка модерации: {p.moderationNote}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-6 font-mono-num text-xs shrink-0">
                        <div>
                          <div className="text-[#92918C]">Цена</div>
                          <div className="text-sm font-bold text-[#C7A77A]">
                            {p.priceStars} ₽
                          </div>
                        </div>
                        <div>
                          <div className="text-[#92918C]">Просмотры / Продажи</div>
                          <div className="text-[#F1F0EC]">
                            {p.viewsCount} / {p.salesCount}
                          </div>
                        </div>
                        <button
                          onClick={() => onSelectProduct(p.id)}
                          className="px-3 py-1.5 bg-[#202020] border border-[#333333] text-[#F1F0EC] hover:border-[#C7A77A] cursor-pointer"
                        >
                          Открыть
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. CREATE PRODUCT FORM */}
          {activeTab === 'CREATE_PRODUCT' && (
            <div className="bg-[#171717] border border-[#333333] p-6 space-y-6">
              <div className="border-b border-[#333333] pb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-[#F1F0EC]">
                    Создание цифрового товара
                  </h2>
                  <p className="text-xs text-[#92918C] mt-0.5">
                    После нажатия «Опубликовать» товар отправляется на предварительную модерацию. Приватные ключи и файлы хранятся в изолированном контейнере.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPreview(!showPreview)}
                  className="px-4 py-2 bg-[#202020] border border-[#333333] text-xs font-medium text-[#F1F0EC] hover:border-[#C7A77A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-4 h-4" />
                  {showPreview ? 'Скрыть предпросмотр' : 'Предпросмотр'}
                </button>
              </div>

              {showPreview && (
                <div className="bg-[#202020] border border-[#C7A77A] p-5 space-y-3">
                  <div className="text-xs text-[#C7A77A] font-mono-num">
                    ПРЕДПРОСМОТР КАРТОЧКИ ТОВАРА
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
                    <div className="aspect-[4/3] bg-[#101010] border border-[#333333] overflow-hidden">
                      <ResilientImage
                        src={coverUrl}
                        alt={title || 'Предпросмотр'}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="md:col-span-2 space-y-2">
                      <div className="text-xs text-[#92918C]">
                        {game} · Выдача: {deliveryMethod} · Формат: {format}
                      </div>
                      <div className="text-lg font-bold text-[#F1F0EC]">
                        {title || 'Название товара'}
                      </div>
                      <p className="text-xs text-[#92918C]">
                        {description || 'Описание товара появится здесь...'}
                      </p>
                      <div className="text-xl font-bold font-mono-num text-[#C7A77A]">
                        {Number(priceStars) || 0} ₽
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Название товара *
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Например: ★ Butterfly Knife | Urban Masked (MW)"
                    className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2.5 text-sm text-[#F1F0EC]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-[#92918C] mb-1.5">
                      Игра *
                    </label>
                    <select
                      value={game}
                      onChange={(e) => setGame(e.target.value)}
                      className="w-full bg-[#101010] border border-[#333333] px-3 py-2.5 text-sm text-[#F1F0EC]"
                    >
                      <option value="CS2">CS2</option>
                      <option value="Dota 2">Dota 2</option>
                      <option value="Rust">Rust</option>
                      <option value="Digital">Digital Goods</option>
                      <option value="DLC">DLC / Дополнения</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-[#92918C] mb-1.5">
                      Категория *
                    </label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(Number(e.target.value))}
                      className="w-full bg-[#101010] border border-[#333333] px-3 py-2.5 text-sm text-[#F1F0EC]"
                    >
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Цена в Telegram Stars (₽) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500000}
                    value={priceStars}
                    onChange={(e) => setPriceStars(e.target.value)}
                    className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2.5 text-sm font-mono-num text-[#C7A77A]"
                  />
                  <div className="text-[11px] text-[#92918C] mt-1 font-mono-num">
                    Комиссия площадки 2%: {Math.max(1, Math.round((Number(priceStars) || 0) * 0.02))} ₽ · Расчётная доля продавца:{' '}
                    {Math.max(0, (Number(priceStars) || 0) - Math.max(1, Math.round((Number(priceStars) || 0) * 0.02)))} ₽
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Обложка товара (выберите из студийного каталога ассетов)
                  </label>
                  <select
                    value={coverUrl}
                    onChange={(e) => setCoverUrl(e.target.value)}
                    className="w-full bg-[#101010] border border-[#333333] px-3 py-2.5 text-sm text-[#F1F0EC]"
                  >
                    {PRESET_COVERS.map((c) => (
                      <option key={c.url} value={c.url}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Характеристика: Износ / Float / Издание
                  </label>
                  <input
                    type="text"
                    value={specWear}
                    onChange={(e) => setSpecWear(e.target.value)}
                    className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2 text-sm text-[#F1F0EC]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Характеристика: Редкость / Коллекция
                  </label>
                  <input
                    type="text"
                    value={specRarity}
                    onChange={(e) => setSpecRarity(e.target.value)}
                    className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2 text-sm text-[#F1F0EC]"
                  />
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Формат предмета и тип лицензии
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={format}
                      onChange={(e) => setFormat(e.target.value)}
                      placeholder="Формат"
                      className="bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                    />
                    <input
                      type="text"
                      value={licenseType}
                      onChange={(e) => setLicenseType(e.target.value)}
                      placeholder="Лицензия"
                      className="bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-[#92918C] mb-1.5">
                    Способ выдачи покупателю после оплаты
                  </label>
                  <select
                    value={deliveryMethod}
                    onChange={(e) => setDeliveryMethod(e.target.value as any)}
                    className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-sm text-[#F1F0EC]"
                  >
                    <option value="KEY">Автоматическая выдача ключа / кода (KEY)</option>
                    <option value="FILE">Автоматическая выдача файла (FILE)</option>
                    <option value="LINK">Защищённая ссылка (LINK)</option>
                    <option value="MANUAL">Ручная передача продавцом (MANUAL)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1.5">
                  Подробное описание товара *
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Опишите характеристики скина, паттерн, комплектацию или состав DLC..."
                  className="w-full bg-[#101010] border border-[#333333] p-3 text-sm text-[#F1F0EC]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#92918C] mb-1.5">
                  Условия покупки и передачи
                </label>
                <input
                  type="text"
                  value={purchaseTerms}
                  onChange={(e) => setPurchaseTerms(e.target.value)}
                  className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2 text-xs text-[#F1F0EC]"
                />
              </div>

              <div className="bg-[#101010] border border-[#333333] p-4 space-y-2">
                <label className="block text-xs font-semibold text-[#C7A77A]">
                  Приватные данные выдачи (ключ, защищённая ссылка или содержимое файла) *
                </label>
                <p className="text-[11px] text-[#92918C]">
                  Эти данные зашифрованы от публичного каталога, проходят автоматическую проверку SHA-256 и выдаются покупателю исключительно после подтверждения successful_payment.
                </p>
                <textarea
                  rows={3}
                  value={secretPayload}
                  onChange={(e) => setSecretPayload(e.target.value)}
                  placeholder="Введите лицензионный ключ, ссылку на получение или содержимое цифрового файла..."
                  className="w-full bg-[#171717] border border-[#333333] p-3 text-xs font-mono-num text-[#F1F0EC]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-[#333333]">
                <button
                  type="button"
                  onClick={() => handleCreateProduct(true)}
                  className="px-5 py-2.5 bg-[#202020] border border-[#333333] text-xs font-semibold text-[#F1F0EC] hover:border-[#92918C] cursor-pointer whitespace-nowrap"
                >
                  Сохранить черновик
                </button>
                <button
                  type="button"
                  onClick={() => setShowPreview(true)}
                  className="px-5 py-2.5 bg-[#202020] border border-[#333333] text-xs font-semibold text-[#F1F0EC] hover:border-[#C7A77A] cursor-pointer whitespace-nowrap"
                >
                  Предпросмотр
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateProduct(false)}
                  className="px-6 py-2.5 bg-[#C7A77A] text-[#101010] text-xs font-semibold hover:bg-[#d4b78c] cursor-pointer whitespace-nowrap"
                >
                  Опубликовать (отправить на модерацию)
                </button>
              </div>
            </div>
          )}

          {/* 4. MY SALES */}
          {activeTab === 'MY_SALES' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'ALL', label: 'Все заказы' },
                  { id: 'PENDING_PAYMENT', label: 'Новые (ожидают оплаты)' },
                  { id: 'PAID', label: 'Оплаченные' },
                  { id: 'DELIVERED', label: 'Выданные' },
                  { id: 'REFUNDED', label: 'Возвращённые' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setSalesFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium border cursor-pointer whitespace-nowrap ${
                      salesFilter === f.id
                        ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                        : 'bg-[#171717] border-[#333333] text-[#92918C]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {filteredSales.length === 0 ? (
                <div className="bg-[#171717] border border-[#333333] p-8 text-sm text-[#92918C]">
                  Заказы с выбранным статусом отсутствуют.
                </div>
              ) : (
                <div className="bg-[#171717] border border-[#333333] divide-y divide-[#333333]">
                  {filteredSales.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 text-xs font-mono-num"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-[#F1F0EC]">
                          Заказ {ord.orderNumber}
                        </div>
                        <div className="text-[#92918C]">
                          Статус: {ord.status} · Выдача: {ord.deliveryStatus} · Скачиваний:{' '}
                          {ord.downloadCount}
                        </div>
                      </div>
                      <div className="flex items-center gap-6">
                        <div>
                          <div className="text-[#92918C]">Сумма</div>
                          <div className="text-[#F1F0EC] font-bold">
                            {ord.totalStars} XTR
                          </div>
                        </div>
                        <div>
                          <div className="text-[#92918C]">Комиссия (2%)</div>
                          <div className="text-[#C7A77A]">
                            -{ord.commissionStars} XTR
                          </div>
                        </div>
                        <div>
                          <div className="text-[#92918C]">Доля продавца</div>
                          <div className="text-[#8FA58D] font-bold">
                            {ord.sellerNetStars} XTR
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. FINANCE & IMMUTABLE LEDGER */}
          {activeTab === 'FINANCE' && (
            <div className="space-y-6">
              {/* Transparent Architecture Notice per Section 13 */}
              <div className="bg-[#202020] border border-[#333333] p-5 space-y-2">
                <div className="text-xs font-bold text-[#C7A77A] flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  РЕГЛАМЕНТ УЧЁТА КОМИССИИ 2% И TELEGRAM STARS (XTR)
                </div>
                <p className="text-xs text-[#92918C] leading-relaxed">
                  Telegram Stars (XTR) не поддерживают автоматическое сплитование произвольных платежей между сторонними аккаунтами в момент транзакции. В соответствии с архитектурой MARKET X здесь отображается исключительно <strong>неизменяемый финансовый журнал учёта</strong> (оборот, удержанная комиссия 2% и расчётная доля продавца 98% для реестра взаиморасчётов), без имитации фиктивного банковского баланса или обещаний мгновенного авто-вывода Stars.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono-num">
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Учтённый оборот продаж</div>
                  <div className="text-2xl font-bold text-[#F1F0EC] mt-1">
                    {overview.grossStars.toLocaleString('ru-RU')} XTR
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Учтённая комиссия площадки (2%)</div>
                  <div className="text-2xl font-bold text-[#C7A77A] mt-1">
                    {overview.commissionStars.toLocaleString('ru-RU')} XTR
                  </div>
                </div>
                <div className="bg-[#171717] border border-[#333333] p-5">
                  <div className="text-xs text-[#92918C]">Расчётная доля продавца (98%)</div>
                  <div className="text-2xl font-bold text-[#8FA58D] mt-1">
                    {overview.netShareStars.toLocaleString('ru-RU')} XTR
                  </div>
                </div>
              </div>

              <div className="bg-[#171717] border border-[#333333] p-6">
                <h3 className="text-base font-bold text-[#F1F0EC] mb-4">
                  Неизменяемый финансовый журнал (SellerLedger)
                </h3>
                {(cabinetData?.ledger || []).length === 0 ? (
                  <div className="text-xs text-[#92918C]">
                    Записей в финансовом журнале пока нет. Они формируются автоматически в транзакции при каждом подтверждённом платеже successful_payment.
                  </div>
                ) : (
                  <div className="divide-y divide-[#333333] text-xs font-mono-num">
                    {cabinetData.ledger.map((entry: any) => (
                      <div
                        key={entry.id}
                        className="py-3 flex flex-col md:flex-row md:items-center justify-between gap-2"
                      >
                        <div>
                          <div className="text-[#F1F0EC] font-semibold">
                            #{entry.id} · {entry.entryType} · Статус: {entry.status}
                          </div>
                          <div className="text-[#92918C] font-sans mt-0.5">
                            {entry.note}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[#F1F0EC]">
                            Оборот: {entry.grossStars} XTR
                          </span>
                          <span className="mx-2 text-[#92918C]">·</span>
                          <span className="text-[#C7A77A]">
                            Комиссия: {entry.commissionStars} XTR
                          </span>
                          <span className="mx-2 text-[#92918C]">·</span>
                          <span className="text-[#8FA58D] font-bold">
                            Доля: {entry.netShareStars} XTR
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
