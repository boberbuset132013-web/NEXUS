'use strict';
/*
 * NEXUS — биллинг: подписки и покупки.
 *
 * ЧЕСТНЫЙ СТАТУС: реальная оплата НЕ подключена. В production покупки выключены.
 * Локальный демо-режим разрешён только при явном DEMO_PURCHASES=true.
 *
 * Архитектура под будущий провайдер: processPayment() — единственная точка,
 * которую нужно заменить (YooKassa/Stripe/...): она должна вернуть
 * {providerPaymentId, status} и дальше webhook-обработчик подтвердит покупку.
 * Таблица purchases.raw зарезервирована под ответы провайдера.
 */
const crypto = require('crypto');
const express = require('express');
const config = require('./config');
const { stmts, now } = require('./db');
const { requireAuth, publicUser, subscriptionOf } = require('./auth');
const { PLANS, PLAN_KEYS } = require('./plans');

const router = express.Router();

// Точка подключения реального платёжного провайдера (пока — заглушка).
// Должна вернуть { providerPaymentId, status: 'completed'|'pending'|'failed' }.
async function processPayment(user, planKey) {
  if (!config.demoPurchases) {
    throw new Error('Платёжный провайдер ещё не подключён. См. README, раздел «Биллинг».');
  }
  return { providerPaymentId: `demo-${crypto.randomBytes(8).toString('hex')}`, status: 'completed' };
}

router.post('/api/billing/purchase', requireAuth, async (req, res) => {
  const planKey = String((req.body || {}).plan || '');
  const plan = PLANS[planKey];
  if (!plan || planKey === 'free') {
    return res.status(400).json({ error: `Неизвестный тариф. Доступны: ${PLAN_KEYS.filter((p) => p !== 'free').join(', ')}` });
  }
  if (!config.demoPurchases) {
    return res.status(503).json({ error: 'Оплата пока недоступна: платёжный провайдер ещё не подключён.' });
  }
  try {
    const payment = await processPayment(req.user, planKey);
    if (payment.status !== 'completed') {
      return res.status(402).json({ error: 'Платёж не подтверждён провайдером.', status: payment.status });
    }
    const purchase = {
      id: crypto.randomBytes(12).toString('hex'),
      user_id: req.user.id,
      plan: planKey,
      amount_rub: plan.priceRub,
      provider: 'demo',
      status: 'completed',
      created_at: now(),
      raw: JSON.stringify({ demo: true, providerPaymentId: payment.providerPaymentId, note: 'Оплата не подключена — активация без списания.' }),
    };
    stmts.insertPurchase.run(purchase);
    stmts.upsertSubscription.run({
      user_id: req.user.id,
      plan: planKey,
      status: 'active',
      started_at: now(),
      expires_at: null, // бессрочно, пока нет реальной оплаты; провайдер задаст срок
    });
    res.json({ ok: true, demo: true, plan: planKey, purchaseId: purchase.id, user: publicUser(req.user) });
  } catch (e) {
    res.status(500).json({ error: `Покупка не выполнена: ${e.message}` });
  }
});

router.post('/api/billing/cancel', requireAuth, (req, res) => {
  const sub = subscriptionOf(req.user.id);
  if (!sub || sub.status !== 'active') {
    return res.status(400).json({ error: 'Активной подписки нет.' });
  }
  stmts.upsertSubscription.run({ user_id: req.user.id, plan: 'free', status: 'canceled', started_at: sub.started_at, expires_at: now() });
  res.json({ ok: true, user: publicUser(req.user) });
});

// История покупок — строго только свои (по user_id из серверной сессии).
router.get('/api/billing/purchases', requireAuth, (req, res) => {
  res.json({ purchases: stmts.listPurchases.all(req.user.id) });
});

module.exports = router;
