import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { adminAuth } from '../lib/firebase-admin.ts';
import { upsertUserByAuth } from '../db/repository.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  telegramId: string | null;
  username: string | null;
  firstName: string;
  lastName: string | null;
  email: string | null;
  role: string;
  isBlocked: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

/**
 * Verifies Telegram Mini App initData signature using HMAC-SHA256("WebAppData", botToken)
 * and checks auth_date freshness (max 24 hours).
 * Never trusts client-provided Telegram ID outside cryptographically signed initData.
 */
export function verifyTelegramInitData(
  rawInitData: string,
  botToken: string,
  maxAgeSeconds = 86400
): {
  telegramId: string;
  username: string | null;
  firstName: string;
  lastName: string | null;
} | null {
  if (!rawInitData || !botToken) {
    return null;
  }

  try {
    const params = new URLSearchParams(rawInitData);
    const providedHash = params.get('hash');
    const authDateStr = params.get('auth_date');
    const userJson = params.get('user');

    if (!providedHash || !authDateStr || !userJson) {
      return null;
    }

    const authDate = Number(authDateStr);
    if (!Number.isFinite(authDate)) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - authDate > maxAgeSeconds || authDate > nowSec + 300) {
      return null;
    }

    const dataCheckPairs: string[] = [];
    params.forEach((val, key) => {
      if (key !== 'hash') {
        dataCheckPairs.push(`${key}=${val}`);
      }
    });
    dataCheckPairs.sort();
    const dataCheckString = dataCheckPairs.join('\n');

    const secretKey = crypto
      .createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest();

    const calculatedHash = crypto
      .createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');

    const providedBuf = Buffer.from(providedHash, 'hex');
    const calculatedBuf = Buffer.from(calculatedHash, 'hex');
    if (
      providedBuf.length !== calculatedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, calculatedBuf)
    ) {
      return null;
    }

    const parsedUser = JSON.parse(userJson);
    if (!parsedUser || !parsedUser.id) {
      return null;
    }

    return {
      telegramId: String(parsedUser.id),
      username: parsedUser.username ? String(parsedUser.username) : null,
      firstName: parsedUser.first_name ? String(parsedUser.first_name) : 'Пользователь',
      lastName: parsedUser.last_name ? String(parsedUser.last_name) : null,
    };
  } catch {
    return null;
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    // 1. Check Telegram Mini App initData header first if present and bot token is configured
    const tgInitData = req.headers['x-telegram-init-data'];
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (typeof tgInitData === 'string' && tgInitData.trim() && botToken) {
      const verifiedTg = verifyTelegramInitData(tgInitData.trim(), botToken);
      if (!verifiedTg) {
        return res.status(401).json({
          error: 'Недействительная или устаревшая подпись Telegram initData',
        });
      }

      const dbUser = await upsertUserByAuth({
        uid: `tg:${verifiedTg.telegramId}`,
        telegramId: verifiedTg.telegramId,
        username: verifiedTg.username,
        firstName: verifiedTg.firstName,
        lastName: verifiedTg.lastName,
        email: null,
      });

      if (dbUser.isBlocked) {
        return res.status(403).json({
          error: `Ваш профиль заблокирован: ${dbUser.blockReason || 'Нарушение правил площадки'}`,
        });
      }

      req.authUser = dbUser;
      return next();
    }

    // 2. Check Firebase Auth Bearer ID token
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split('Bearer ')[1];
      const decodedToken = await adminAuth.verifyIdToken(token);
      const email = decodedToken.email || null;
      const displayName =
        decodedToken.name || (email ? email.split('@')[0] : 'Пользователь');

      const dbUser = await upsertUserByAuth({
        uid: decodedToken.uid,
        telegramId: null,
        username: email ? email.split('@')[0] : null,
        firstName: displayName,
        lastName: null,
        email,
      });

      if (dbUser.isBlocked) {
        return res.status(403).json({
          error: `Ваш профиль заблокирован: ${dbUser.blockReason || 'Нарушение правил площадки'}`,
        });
      }

      req.authUser = dbUser;
      return next();
    }

    // 3. Seamless Mini App Web Preview session when running in browser preview
    const previewUidHeader = req.headers['x-marketx-session'];
    if (typeof previewUidHeader === 'string' && previewUidHeader.trim()) {
      const cleanSessionId = previewUidHeader
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 48);
      if (cleanSessionId.length >= 8) {
        const dbUser = await upsertUserByAuth({
          uid: `preview:${cleanSessionId}`,
          telegramId: null,
          username: 'marketx_member',
          firstName: 'Участник MARKET X',
          lastName: null,
          email: null,
        });

        if (dbUser.isBlocked) {
          return res.status(403).json({
            error: `Ваш профиль заблокирован: ${dbUser.blockReason || 'Нарушение правил площадки'}`,
          });
        }

        req.authUser = dbUser;
        return next();
      }
    }

    return res.status(401).json({
      error: 'Требуется авторизация (Telegram Mini App initData или Google Sign-In)',
    });
  } catch (error) {
    console.error('Authentication verification failed:', error);
    return res.status(401).json({ error: 'Ошибка проверки токена авторизации' });
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Требуется авторизация' });
  }
  if (req.authUser.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Доступ запрещён: требуются подтверждённые права администратора MARKET X',
    });
  }
  return next();
};
