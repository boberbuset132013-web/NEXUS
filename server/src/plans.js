'use strict';
/*
 * NEXUS — тарифы. Единственный источник истины для лимитов (сервер всегда
 * решает по плану, клиент лимиты только отображает).
 *
 * Гость === Free: одинаковые возможности и ограничения, реклама у обоих.
 * Регистрация сама по себе ничего не даёт — она нужна для сохранения покупок.
 */
const PLANS = {
  free: {
    key: 'free',
    name: 'Free',
    priceRub: 0,
    adFree: false,
    limits: {
      maxSessions: 1,        // одновременных сессий
      sessionMinutes: 30,    // длительность одной сессии
      resolution: '1280x800',
    },
    features: [
      'Удалённый браузер Chromium',
      '1 сессия одновременно',
      'Сессия до 30 минут',
      'Разрешение 1280×800',
      'С рекламой',
    ],
  },
  pro: {
    key: 'pro',
    name: 'Pro',
    priceRub: 299,
    adFree: true,
    limits: {
      maxSessions: 2,
      sessionMinutes: 240,
      resolution: '1600x900',
    },
    features: [
      'Всё из Free, без рекламы',
      '2 сессии одновременно',
      'Сессия до 4 часов',
      'Разрешение 1600×900',
    ],
  },
  proplus: {
    key: 'proplus',
    name: 'Pro+',
    priceRub: 599,
    adFree: true,
    limits: {
      maxSessions: 4,
      sessionMinutes: 480,
      resolution: '1920x1080',
    },
    features: [
      'Всё из Pro',
      '4 сессии одновременно',
      'Сессия до 8 часов',
      'Разрешение 1920×1080',
    ],
  },
};

const PLAN_KEYS = Object.keys(PLANS);

function planFor(user) {
  // Подписка хранится в таблице subscriptions; здесь — дефолт.
  return user && user.plan && PLANS[user.plan] ? user.plan : 'free';
}

module.exports = { PLANS, PLAN_KEYS, planFor };
