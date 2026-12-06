import Stripe from 'stripe';
import { config } from '../config/env.js';
import { User } from '../models/User.js';
import { UserCredit } from '../models/UserCredit.js';
import { CreditTransaction } from '../models/CreditTransaction.js';
import { CreditOperation } from '../models/CreditOperation.js';
import { PLAN_LIMITS } from '../config/saasRules.js';
import { creditOperation, creditError, creditHash } from './creditOperations.js';

const stripe = config.stripeSecretKey ? new Stripe(config.stripeSecretKey) : null;
const idOf = value => typeof value === 'string' ? value : value?.id;
const checkoutUserQuery = subject => subject.startsWith('user:') && /^[a-f0-9]{24}$/i.test(subject.slice(5))
  ? { _id: subject.slice(5) } : { uid: subject };
function product(priceId) {
  for (const [key, bonus] of [['plus', 0], ['plus_quarterly', 100], ['plus_annual', 140],
    ['pro', 0], ['pro_quarterly', 150], ['pro_annual', 210], ['ultra', 0], ['ultra_quarterly', 200], ['ultra_annual', 280]]) {
    if (priceId && config.stripePrices[key] === priceId) return { plan: key.split('_')[0].toUpperCase(), amount: bonus };
  }
  for (const amount of [100, 300, 500, 1500]) if (priceId && config.stripePrices['credits' + amount] === priceId) return { amount };
  throw creditError('UNKNOWN_PAYMENT_PRODUCT', 400);
}
function periodOf(subscription) {
  const item = subscription.items?.data?.[0];
  const start = subscription.current_period_start ?? item?.current_period_start;
  const end = subscription.current_period_end ?? item?.current_period_end;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start <= 0 || end <= start) throw creditError('INVALID_SUBSCRIPTION_PERIOD', 503);
  return { start, end };
}
class StripeService {
  isConfigured() { return Boolean(stripe); }
  getStripeInstance() { return stripe; }
  async createCheckoutSession(userId, email, priceId, mode = 'subscription') {
    if (!stripe) throw creditError('PAYMENTS_UNAVAILABLE', 503);
    product(priceId);
    const session = await stripe.checkout.sessions.create({ payment_method_types: ['card'], customer_email: email,
      client_reference_id: userId, line_items: [{ price: priceId, quantity: 1 }], mode,
      success_url: config.corsOrigin + '/?payment=success&session_id={CHECKOUT_SESSION_ID}', cancel_url: config.corsOrigin + '/?payment=canceled' });
    return session.url;
  }
  async applyPeriod(user, subscription, plan, session) {
    const { start, end } = periodOf(subscription);
    if (!['active', 'trialing'].includes(subscription.status) || start * 1000 > Date.now() || end * 1000 <= Date.now()) throw creditError('SUBSCRIPTION_NOT_ACTIVE', 403);
    if (user.subscriptionId && user.subscriptionId !== subscription.id && user.subscriptionRenewsAt > new Date()) throw creditError('SUBSCRIPTION_RECONCILIATION_REQUIRED');
    if (user.subscriptionRenewsAt && user.subscriptionRenewsAt.getTime() > end * 1000) throw creditError('STALE_SUBSCRIPTION_EVENT');
    const key = subscription.id + ':' + start + ':' + end;
    const periodId = creditHash('subscription_period:' + user._id + ':' + key);
    const existing = await CreditOperation.findById(periodId).session(session);
    if (!existing) {
      const limits = PLAN_LIMITS[plan];
      await CreditOperation.create([{ _id: periodId, userId: user._id, kind: 'subscription_period', fingerprint: key, result: { plan } }], { session });
      await UserCredit.updateOne({ userId: user._id }, { $set: { monthlyCredits: limits.monthlyCredits,
        dailyCredits: limits.dailyCredits, lastDailyReset: new Date() }, $setOnInsert: { _id: user._id, purchasedCredits: 0 } }, { upsert: true, session });
      await CreditTransaction.create([{ userId: user._id, type: 'monthly_grant', amount: limits.monthlyCredits,
        featureUsed: 'subscription_period', referenceId: key }], { session });
    }
    const updated = await User.updateOne({ _id: user._id }, { $set: { plano: plan.toLowerCase(), planStatus: subscription.status,
      subscriptionId: subscription.id, subscriptionRenewsAt: new Date(end * 1000) } }, { session, runValidators: true });
    if (updated.matchedCount !== 1) throw creditError('CREDIT_USER_NOT_FOUND', 401);
  }
  async fulfillOrder(checkout) {
    if (!stripe) throw creditError('PAYMENTS_UNAVAILABLE', 503);
    if (typeof checkout?.id !== 'string' || !checkout.id || checkout.payment_status !== 'paid'
      || typeof checkout.client_reference_id !== 'string') throw creditError('INVALID_PAYMENT_SESSION', 400);
    const subject = checkout.client_reference_id;
    const user = await User.findOne(checkoutUserQuery(subject));
    if (!user) throw creditError('CREDIT_USER_NOT_FOUND', 401);
    const items = await stripe.checkout.sessions.listLineItems(checkout.id);
    if (items.has_more || items.data?.length !== 1 || items.data[0].quantity !== 1) throw creditError('INVALID_PAYMENT_ITEMS', 400);
    const priceId = idOf(items.data[0].price), benefit = product(priceId);
    if (checkout.mode !== (benefit.plan ? 'subscription' : 'payment')) throw creditError('INVALID_PAYMENT_MODE', 400);
    const subscription = benefit.plan ? await stripe.subscriptions.retrieve(idOf(checkout.subscription)) : null;
    if (benefit.plan && !subscription?.id) throw creditError('INVALID_SUBSCRIPTION', 503);
    if (benefit.plan && (subscription.items?.has_more || subscription.items?.data?.length !== 1
      || subscription.items.data[0].quantity !== 1
      || product(idOf(subscription.items.data[0].price)).plan !== benefit.plan)) throw creditError('SUBSCRIPTION_RECONCILIATION_REQUIRED');
    return creditOperation({ userId: user._id, kind: 'stripe_checkout', key: checkout.id,
      fingerprint: creditHash(JSON.stringify({ subject, priceId, subscription: idOf(checkout.subscription) || null })) }, async session => {
      if (await CreditTransaction.findOne({ type: 'purchase', referenceId: checkout.id }).session(session)) throw creditError('PAYMENT_RECONCILIATION_REQUIRED');
      const current = await User.findById(user._id).session(session);
      if (!current) throw creditError('CREDIT_USER_NOT_FOUND', 401);
      if (benefit.plan) await this.applyPeriod(current, subscription, benefit.plan, session);
      if (benefit.amount > 0) await UserCredit.updateOne({ userId: user._id }, { $inc: { purchasedCredits: benefit.amount },
        $setOnInsert: { _id: user._id, monthlyCredits: 0, dailyCredits: PLAN_LIMITS.FREE.dailyCredits, lastDailyReset: new Date() } }, { upsert: true, session });
      await CreditTransaction.create([{ userId: user._id, type: 'purchase', amount: benefit.amount,
        featureUsed: benefit.plan ? 'plano_' + benefit.plan.toLowerCase() : 'creditos_' + benefit.amount, referenceId: checkout.id }], { session });
      return { fulfilled: true };
    });
  }
  async verifySessionAndFulfill(sessionId, currentUser) {
    if (!stripe || typeof sessionId !== 'string' || !/^cs_[a-zA-Z0-9_]{1,200}$/.test(sessionId)) throw creditError('INVALID_PAYMENT_SESSION', 400);
    const checkout = await stripe.checkout.sessions.retrieve(sessionId);
    const owner = checkout?.client_reference_id;
    if (typeof owner !== 'string') throw creditError('INVALID_PAYMENT_SESSION', 400);
    const user = await User.findOne(checkoutUserQuery(owner));
    const principalId = currentUser?.userId || currentUser?._id?.toString();
    if (!user || !currentUser || (principalId ? String(user._id) !== principalId : user.uid !== currentUser.uid)) throw creditError('PAYMENT_OWNER_MISMATCH', 403);
    if (checkout.payment_status !== 'paid') return { success: false, status: checkout.payment_status };
    await this.fulfillOrder(checkout);
    const wallet = await UserCredit.findOne({ userId: user._id });
    const updatedUser = await User.findById(user._id);
    return { success: true, status: 'paid', user: { email: updatedUser.email, name: updatedUser.name, plano: updatedUser.plano,
      creditBalance: wallet ? wallet.dailyCredits + wallet.monthlyCredits + wallet.purchasedCredits : 0 } };
  }
  async handleWebhook(body, signature) {
    if (!stripe) throw creditError('PAYMENTS_UNAVAILABLE', 503);
    const event = stripe.webhooks.constructEvent(body, signature, config.stripeWebhookSecret);
    if (!event.id || !Number.isSafeInteger(event.created)) throw creditError('INVALID_PAYMENT_EVENT', 400);
    const object = event.data.object;
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type)) {
      if (object.payment_status === 'paid') await this.fulfillOrder(object);
    } else if (event.type === 'invoice.payment_succeeded') {
      const subscriptionId = idOf(object.subscription) || idOf(object.parent?.subscription_details?.subscription);
      if (!subscriptionId) return { received: true };
      if (!object.id || (object.paid !== true && object.status !== 'paid')) throw creditError('INVALID_PAID_INVOICE', 400);
      const subscription = await stripe.subscriptions.retrieve(subscriptionId);
      if (idOf(subscription.latest_invoice) !== object.id) return { received: true, ignored: 'OUTDATED_INVOICE' };
      const user = await User.findOne({ subscriptionId });
      if (!user) throw creditError('PAYMENT_USER_RECONCILIATION_REQUIRED', 503);
      const benefit = product(idOf(subscription.items?.data?.[0]?.price));
      if (!benefit.plan) throw creditError('INVALID_SUBSCRIPTION_PRODUCT', 400);
      await creditOperation({ userId: user._id, kind: 'stripe_invoice', key: object.id, fingerprint: creditHash(subscriptionId) }, async session => {
        const current = await User.findOne({ _id: user._id, subscriptionId }).session(session);
        if (!current) throw creditError('PAYMENT_USER_RECONCILIATION_REQUIRED', 503);
        await this.applyPeriod(current, subscription, benefit.plan, session);
        return { fulfilled: true };
      });
    } else if (['customer.subscription.deleted', 'customer.subscription.updated'].includes(event.type)) {
      // A delayed event must not restore a stale provider status.
      const subscription = await stripe.subscriptions.retrieve(object.id);
      const user = await User.findOne({ subscriptionId: subscription.id });
      if (!user) return { received: true };
      const { end } = periodOf(subscription);
      await creditOperation({ userId: user._id, kind: 'stripe_status', key: event.id, fingerprint: creditHash(subscription.id) }, async session => {
        const current = await User.findOne({ _id: user._id, subscriptionId: subscription.id }).session(session);
        if (!current) return {};
        const active = ['active', 'trialing'].includes(subscription.status) && end * 1000 > Date.now();
        const status = ['active', 'trialing', 'past_due', 'canceled'].includes(subscription.status) ? subscription.status : 'past_due';
        const fields = { planStatus: status, subscriptionRenewsAt: new Date(end * 1000) };
        if (!active) fields.plano = 'free';
        else {
          const providerPlan = product(idOf(subscription.items?.data?.[0]?.price)).plan;
          const tiers = ['FREE', 'PLUS', 'PRO', 'ULTRA'];
          const currentPlan = current.plano === 'premium' ? 'ULTRA' : String(current.plano).toUpperCase();
          // Status alone can reduce access, but only a paid benefit can promote it.
          if (providerPlan && tiers.indexOf(providerPlan) < tiers.indexOf(currentPlan)) fields.plano = providerPlan.toLowerCase();
        }
        await User.updateOne({ _id: user._id, subscriptionId: subscription.id }, { $set: fields }, { session, runValidators: true });
        if (!active && current.plano !== 'free') await UserCredit.updateOne({ userId: user._id }, { $set: { monthlyCredits: PLAN_LIMITS.FREE.monthlyCredits,
          dailyCredits: PLAN_LIMITS.FREE.dailyCredits, lastDailyReset: new Date() } }, { session });
        return { updated: true };
      });
    }
    return { received: true };
  }
}
export const stripeService = new StripeService();
