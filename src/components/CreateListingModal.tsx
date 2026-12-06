import React, { useRef, useState } from 'react';
import { ImagePlus, Upload, X, Check } from 'lucide-react';
import { CategoryItem } from '../types/marketplace.ts';
import { apiRequest } from '../lib/api.ts';
import { ResilientImage } from './ResilientImage.tsx';

interface CreateListingModalProps {
  isOpen: boolean;
  categories: CategoryItem[];
  onClose: () => void;
  onCreated: (productId: number) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STUDIO_PHOTOS = [
  {
    label: 'Karambit Obsidian Carbon',
    url: '/src/assets/images/hero_karambit_obsidian_1796561230451.jpg',
  },
  {
    label: 'AWP Graphite Bronze',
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

function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл изображения'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Некорректный формат изображения'));
      img.onload = () => {
        const maxDim = 960;
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const CreateListingModal: React.FC<CreateListingModalProps> = ({
  isOpen,
  categories,
  onClose,
  onCreated,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priceRubles, setPriceRubles] = useState('');
  const [coverUrl, setCoverUrl] = useState(STUDIO_PHOTOS[0].url);
  const [customImageUrl, setCustomImageUrl] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [game, setGame] = useState('CS2');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id || 1);
  const [secretPayload, setSecretPayload] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      setCoverUrl(dataUrl);
      setUploadedFileName(file.name);
      setCustomImageUrl('');
      onNotify(`Фото «${file.name}» загружено`);
    } catch (err: any) {
      onNotify(err.message || 'Ошибка чтения фото', true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericPrice = Math.round(Number(priceRubles));
    if (!title.trim() || title.trim().length < 2) {
      onNotify('Введите название объявления', true);
      return;
    }
    if (!description.trim() || description.trim().length < 3) {
      onNotify('Введите описание объявления', true);
      return;
    }
    if (!Number.isFinite(numericPrice) || numericPrice < 1) {
      onNotify('Укажите корректную цену в рублях (₽)', true);
      return;
    }

    const finalCover = customImageUrl.trim() ? customImageUrl.trim() : coverUrl;

    setSubmitting(true);
    try {
      const res = await apiRequest<{ product: { id: number; title: string } }>(
        '/api/seller/products',
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim(),
            priceStars: numericPrice,
            coverUrl: finalCover,
            game,
            categoryId: categoryId || categories[0]?.id || 1,
            deliveryMethod: 'KEY',
            secretPayload:
              secretPayload.trim() ||
              `Код выдачи по объявлению «${title.trim()}» (${numericPrice.toLocaleString('ru-RU')} ₽)`,
            isDraft: false,
          }),
        }
      );

      onNotify(`Объявление «${res.product.title}» опубликовано и добавлено в Каталог!`);
      setTitle('');
      setDescription('');
      setPriceRubles('');
      setCustomImageUrl('');
      setUploadedFileName('');
      setSecretPayload('');
      onCreated(res.product.id);
    } catch (err: any) {
      onNotify(err.message || 'Не удалось создать объявление', true);
    } finally {
      setSubmitting(false);
    }
  };

  const activePreviewUrl = customImageUrl.trim() ? customImageUrl.trim() : coverUrl;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#171717] border border-[#333333] max-w-2xl w-full p-6 space-y-5 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-[#333333]">
          <div>
            <div className="text-xs text-[#C7A77A] font-mono-num">
              НОВОЕ ОБЪЯВЛЕНИЕ · ПРЯМАЯ ПУБЛИКАЦИЯ В КАТАЛОГ
            </div>
            <h2 className="text-xl font-bold text-[#F1F0EC] mt-0.5">
              Создать объявление
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#92918C] hover:text-[#F1F0EC] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 1. Photo Upload & Preview */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start bg-[#101010] border border-[#333333] p-4">
            <div className="md:col-span-5 aspect-[4/3] bg-[#171717] border border-[#333333] overflow-hidden">
              <ResilientImage
                src={activePreviewUrl}
                alt={title || 'Предпросмотр фото объявления'}
                game={game}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="md:col-span-7 space-y-3">
              <label className="block text-xs font-semibold text-[#F1F0EC]">
                1. Фотография товара *
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-2.5 px-4 bg-[#202020] border border-[#C7A77A] text-[#C7A77A] text-xs font-semibold hover:bg-[#292929] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {uploadedFileName
                  ? `Загружено: ${uploadedFileName} (Заменить фото)`
                  : 'Загрузить своё фото с устройства'}
              </button>

              <div>
                <label className="block text-[11px] text-[#92918C] mb-1">
                  Или вставьте прямую ссылку на фото (URL) / выберите пресет:
                </label>
                <input
                  type="text"
                  value={customImageUrl}
                  onChange={(e) => setCustomImageUrl(e.target.value)}
                  placeholder="https://... (необязательно)"
                  className="w-full bg-[#171717] border border-[#333333] px-3 py-1.5 text-xs text-[#F1F0EC] mb-2"
                />
                <div className="grid grid-cols-3 gap-1.5">
                  {STUDIO_PHOTOS.map((preset) => (
                    <button
                      type="button"
                      key={preset.url}
                      onClick={() => {
                        setCoverUrl(preset.url);
                        setCustomImageUrl('');
                        setUploadedFileName('');
                      }}
                      className={`px-2 py-1 text-[11px] border truncate cursor-pointer ${
                        !customImageUrl && coverUrl === preset.url
                          ? 'bg-[#292929] border-[#C7A77A] text-[#C7A77A]'
                          : 'bg-[#171717] border-[#333333] text-[#92918C]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 2. Title & Price in Rubles */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-8">
              <label className="block text-xs font-semibold text-[#F1F0EC] mb-1.5">
                2. Название объявления *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Например: ★ Karambit | Doppler Phase 2 (Factory New)"
                className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2.5 text-sm text-[#F1F0EC] focus:outline-none focus:border-[#C7A77A]"
              />
            </div>

            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-[#F1F0EC] mb-1.5">
                3. Цена в рублях (₽) *
              </label>
              <div className="relative">
                <input
                  type="number"
                  required
                  min={1}
                  max={50000000}
                  value={priceRubles}
                  onChange={(e) => setPriceRubles(e.target.value)}
                  placeholder="4500"
                  className="w-full bg-[#101010] border border-[#333333] pl-3.5 pr-8 py-2.5 text-sm font-mono-num text-[#C7A77A] focus:outline-none focus:border-[#C7A77A]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono-num text-[#92918C]">
                  ₽
                </span>
              </div>
            </div>
          </div>

          {/* 3. Game & Category */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#92918C] mb-1">
                Игра / Дисциплина
              </label>
              <select
                value={game}
                onChange={(e) => setGame(e.target.value)}
                className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
              >
                <option value="CS2">CS2</option>
                <option value="Dota 2">Dota 2</option>
                <option value="Rust">Rust</option>
                <option value="Digital">Цифровые товары</option>
                <option value="DLC">Игровые дополнения (DLC)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#92918C] mb-1">
                Категория каталога
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(Number(e.target.value))}
                className="w-full bg-[#101010] border border-[#333333] px-3 py-2 text-xs text-[#F1F0EC]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 4. Description */}
          <div>
            <label className="block text-xs font-semibold text-[#F1F0EC] mb-1.5">
              4. Описание товара *
            </label>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Опишите состояние предмета, Float, паттерн или условия передачи покупателю..."
              className="w-full bg-[#101010] border border-[#333333] p-3 text-sm text-[#F1F0EC] focus:outline-none focus:border-[#C7A77A]"
            />
          </div>

          {/* Optional digital key / payload */}
          <div>
            <label className="block text-xs text-[#92918C] mb-1">
              Скрытый ключ или данные для автовыдачи покупателю после оплаты (необязательно)
            </label>
            <input
              type="text"
              value={secretPayload}
              onChange={(e) => setSecretPayload(e.target.value)}
              placeholder="Ключ активации, ссылка на трейд или инструкция (скрыто до покупки)"
              className="w-full bg-[#101010] border border-[#333333] px-3.5 py-2 text-xs font-mono-num text-[#F1F0EC]"
            />
          </div>

          <div className="flex items-center justify-between pt-4 border-t border-[#333333]">
            <span className="text-xs text-[#92918C]">
              После публикации объявление сразу появится в Каталоге.
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 bg-[#202020] border border-[#333333] text-xs font-semibold text-[#92918C] hover:text-[#F1F0EC] cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-2.5 bg-[#C7A77A] text-[#101010] text-xs font-bold hover:bg-[#d4b78c] transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <ImagePlus className="w-4 h-4" />
                {submitting ? 'Публикация...' : 'Опубликовать в Каталог'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
