import { Paddle, Environment } from '@paddle/paddle-node-sdk';
import admin from 'firebase-admin';

/**
 * Vercel Serverless Configuration:
 * MUST disable body parsing so we receive the raw bytes for HMAC verification.
 * If bodyParser is enabled, the body is pre-parsed and the raw bytes are lost,
 * which causes paddle.webhooks.unmarshal() to fail signature verification.
 */
export const config = {
  api: {
    bodyParser: false
  }
};

import { getFirebaseAdmin } from '../_lib/firebaseAdmin.js';


// ---------------------------------------------------------------------------
// Firestore helpers
// ---------------------------------------------------------------------------

/**
 * Upserts subscription/access fields on a Firestore user doc.
 * Lookup: UID first, then email fallback.
 * Uses merge:true so unrelated fields are never overwritten.
 */
async function updateUserSubscription(
  userId,
  customerEmail,
  updateFields,
  subscriptionGuard = null // { subId: string, requireMatch: boolean }
) {
  try {
    const adminApp = getFirebaseAdmin();
    if (!adminApp) { console.error('[Paddle Webhook] Firebase Admin init failed'); return false; }
    const db = admin.firestore();
    let ref = null;

    if (userId && typeof userId === 'string' && userId.trim() && userId !== 'unknown') {
      const docRef = db.collection('users').doc(userId.trim());
      const snap = await docRef.get();
      if (snap.exists) ref = docRef;
    }
    if (!ref && customerEmail && customerEmail.includes('@')) {
      const q = await db.collection('users')
        .where('email', '==', customerEmail.toLowerCase().trim())
        .limit(1).get();
      if (!q.empty) ref = q.docs[0].ref;
    }
    if (ref) {
      // subscription.* olayları için güvenlik kalkanı:
      if (subscriptionGuard && subscriptionGuard.subId) {
        const currentSnap = await ref.get();
        const currentData = currentSnap.exists ? currentSnap.data() : {};

        // 1. Kullanıcı Ömür Boyu (isLifetime) ise abonelik durum alanları EZİLEMEZ.
        if (currentData.isLifetime === true) {
          console.log(`[Paddle Webhook] Ignored subscription event (${subscriptionGuard.subId}) for Lifetime user ${ref.id}`);
          return true;
        }

        // 2. updated, canceled, past_due olaylarında: gelen abonelik kimliği belgedeki
        //    aktif abonelikle eşleşmiyorsa eski olay yoksayılır.
        if (subscriptionGuard.requireMatch) {
          const existingSubId = currentData.paddleSubscriptionId;
          if (existingSubId && existingSubId !== subscriptionGuard.subId) {
            console.log(`[Paddle Webhook] Ignored mismatched subscription event (${subscriptionGuard.subId}) because user ${ref.id} has active subscription ${existingSubId}`);
            return true;
          }
        }
      }

      await ref.set(
        { ...updateFields, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
      console.log('[Paddle Webhook] User updated:', ref.id, updateFields);
      return true;
    }
    console.warn('[Paddle Webhook] No user found. UID:', userId, 'Email:', customerEmail);
    return false;
  } catch (err) { console.error('[Paddle Webhook] Firestore error:', err); return false; }
}

/**
 * Upserts a Paddle customer record in the paddle_customers collection.
 * Keyed on Paddle customer ID - safe to replay.
 */
async function upsertCustomer(customerId, fields) {
  if (!customerId) return;
  try {
    const app = getFirebaseAdmin();
    if (!app) return;
    await admin.firestore()
      .collection('paddle_customers').doc(customerId)
      .set(
        { ...fields, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
        { merge: true }
      );
    console.log('[Paddle Webhook] Customer upserted:', customerId);
  } catch (err) { console.error('[Paddle Webhook] Customer upsert error:', err); }
}

// ---------------------------------------------------------------------------
// Raw-body reader
// ---------------------------------------------------------------------------

/**
 * Reads raw UTF-8 request body.
 *
 * CRITICAL: Pass the exact raw bytes to paddle.webhooks.unmarshal().
 * Do NOT JSON.parse/re-stringify the body - the byte representation changes
 * and HMAC verification will fail on every single request.
 */
async function getRawBody(req) {
  if (req.rawBody && typeof req.rawBody === 'string') return req.rawBody;
  if (typeof req.body === 'string') return req.body;
  // Do NOT: return JSON.stringify(req.body) - this breaks HMAC

  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// Idempotency guard
// ---------------------------------------------------------------------------

/**
 * Returns true if this Paddle event was already processed; marks it if not.
 * Paddle delivers at-least-once and events can arrive out of order.
 * Keyed on eventData.eventId in the paddle_webhook_events collection.
 */
async function isAlreadyProcessed(db, eventId) {
  if (!eventId || !db) return false;
  const ref = db.collection('paddle_webhook_events').doc(eventId);
  try {
    const snap = await ref.get();
    if (snap.exists) { console.log('[Paddle] Duplicate ignored:', eventId); return true; }
    await ref.set({
      processedAt: admin.firestore.FieldValue.serverTimestamp(),
      expireAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) // 30-day TTL
    });
    return false;
  } catch (err) {
    // If Firestore is unreachable, proceed rather than drop the event
    console.warn('[Paddle] Idempotency check failed (proceeding):', err.message);
    return false;
  }
}

// ---------------------------------------------------------------------------
// Basic plan event detector (discontinued plan)
// ---------------------------------------------------------------------------

/**
 * Returns true if the Paddle subscription/transaction payload belongs to the
 * discontinued Basic plan (matched by price ID, customData.planId, or customData.plan).
 */
function isBasicEvent(data) {
  if (!data) return false;
  const basicPriceId = (process.env.PADDLE_PRICE_BASIC || 'pri_01m2c1yyzta4wwxdwf6h5mbyh7').trim().toLowerCase();
  const items = Array.isArray(data.items) ? data.items : [];
  const hasBasicPrice = items.some((item) => {
    const pid = (item?.price?.id || item?.priceId || '').trim().toLowerCase();
    return pid && pid === basicPriceId;
  });
  if (hasBasicPrice) return true;

  const customPlanId = (data?.customData?.planId || '').trim().toLowerCase();
  if (customPlanId === 'basic') return true;

  const customPlan = (data?.customData?.plan || '').trim().toLowerCase();
  if (customPlan.includes('basic')) return true;

  return false;
}

// ---------------------------------------------------------------------------
// Main handler
// ---------------------------------------------------------------------------

/**
 * Paddle Webhook Handler - Vercel Serverless Function
 * Route: POST /api/webhook/paddle
 *
 * Security checklist:
 *  - bodyParser: false preserves raw bytes needed for HMAC
 *  - Verified with PADDLE_WEBHOOK_SECRET_KEY (the SIGNING SECRET, not the API key)
 *  - Returns 400 on bad signature so Paddle keeps retrying (2xx = stop retrying)
 *  - Idempotency guard on eventId prevents double-processing on retries
 *  - All Firestore writes are merge upserts - safe to replay
 *  - Returns 500 on handler errors so Paddle retries the valid-but-failed event
 */
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const signature = req.headers['paddle-signature'] || req.headers['Paddle-Signature'] || '';

  // Use the WEBHOOK SIGNING SECRET from Paddle Dashboard > Developer Tools > Notifications.
  // This is NOT the same value as your Paddle API key.
  const webhookSecret = (
    process.env.PADDLE_WEBHOOK_SECRET_KEY ||
    process.env.PADDLE_WEBHOOK_KEY ||
    ''
  ).trim();

  const apiKey = (
    process.env.PADDLE_API_KEY ||
    process.env.PADDLE_SERVER_API_KEY ||
    ''
  ).trim();

  const isExplicitProduction = (process.env.PADDLE_ENV || '').toLowerCase() === 'production';
  const isKeyProduction = apiKey.startsWith('pdl_live_');
  const environment = (isExplicitProduction || isKeyProduction)
    ? Environment.production
    : Environment.sandbox;

  if (!webhookSecret) {
    console.error('[Paddle Webhook] PADDLE_WEBHOOK_SECRET_KEY is not set.');
    return res.status(500).json({ error: 'Webhook secret not configured on server' });
  }

  // Read raw body - must be done before any parsing
  let rawBody;
  try {
    rawBody = await getRawBody(req);
  } catch (e) {
    console.error('[Paddle Webhook] Failed to read body:', e);
    return res.status(400).json({ error: 'Could not read request body' });
  }

  // Verify signature - unmarshal performs HMAC-SHA256 check
  let eventData;
  try {
    const paddle = new Paddle(apiKey || 'placeholder', { environment });
    eventData = await paddle.webhooks.unmarshal(rawBody, webhookSecret, signature);
  } catch (e) {
    // Return 400, NOT 2xx - a 2xx response tells Paddle the delivery succeeded
    // and it stops all retry attempts. 4xx keeps Paddle retrying.
    console.error('[Paddle Webhook] Signature verification failed:', e.message);
    return res.status(400).json({ error: 'Invalid webhook signature', details: e.message });
  }

  console.log('[Paddle Webhook] Verified:', eventData.eventType, '| eventId:', eventData.eventId);

  // Idempotency guard - prevent double-processing on Paddle retries
  const adminApp = getFirebaseAdmin();
  const db = adminApp ? admin.firestore() : null;
  if (await isAlreadyProcessed(db, eventData.eventId)) {
    return res.status(200).json({ success: true, duplicate: true, eventId: eventData.eventId });
  }

  // Route to typed handlers
  try {
    switch (eventData.eventType) {
      case 'transaction.completed':
      case 'transaction.paid': {
        const tx = eventData.data;
        if (isBasicEvent(tx)) {
          console.warn('[paddle-webhook] Temel plan olayı yok sayıldı', {
            eventType: eventData.eventType,
            subscriptionId: tx?.subscriptionId || null,
            priceId: tx?.items?.[0]?.price?.id || tx?.items?.[0]?.priceId || null,
            userId: tx?.customData?.userId || null
          });
          break;
        }
        const email = tx?.customer?.email || tx?.customData?.email || tx?.details?.customer?.email;
        const uid = tx?.customData?.userId;
        const plan = tx?.customData?.plan || 'Annual Pro Membership';
        const pid = (tx?.customData?.planId || '').toLowerCase();
        const isLifetime = pid === 'lifetime' || plan.toLowerCase().includes('lifetime');
        console.log('[Paddle] transaction.completed email:', email, 'plan:', plan, 'isLifetime:', isLifetime);

        // Ömür Boyu satın alındığında: Kullanıcının mevcut yıllık aboneliği varsa Paddle'dan iptal et
        if (isLifetime) {
          try {
            const adminApp = getFirebaseAdmin();
            if (adminApp) {
              const db = admin.firestore();
              let userDocSnap = null;
              if (uid && typeof uid === 'string' && uid.trim() && uid !== 'unknown') {
                const docRef = db.collection('users').doc(uid.trim());
                userDocSnap = await docRef.get();
              }
              if ((!userDocSnap || !userDocSnap.exists) && email && email.includes('@')) {
                const q = await db.collection('users')
                  .where('email', '==', email.toLowerCase().trim())
                  .limit(1).get();
                if (!q.empty) userDocSnap = q.docs[0];
              }

              const existingSubId = userDocSnap?.exists ? userDocSnap.data()?.paddleSubscriptionId : null;
              if (existingSubId) {
                console.log(`[Paddle Webhook] Cancelling existing recurring subscription ${existingSubId} for Lifetime transition.`);
                try {
                  const paddleClient = new Paddle(apiKey || 'placeholder', { environment });
                  await paddleClient.subscriptions.cancel(existingSubId, { effectiveFrom: 'immediately' });
                  console.log(`[Paddle Webhook] Successfully cancelled subscription ${existingSubId}`);
                } catch (cancelErr) {
                  console.warn(`[Paddle Webhook] Could not cancel subscription ${existingSubId}:`, cancelErr.message);
                }
              }
            }
          } catch (lookupErr) {
            console.warn('[Paddle Webhook] Lifetime subscription check error:', lookupErr.message);
          }
        }

        if (isLifetime) {
          // Ömür Boyu: Tek seferlik satın alma (Paddle abonelik olayı üretmez).
          // Mevcut davranış ve durum alanı ('active') birebir korunur.
          await updateUserSubscription(uid, email, {
            isPro: true,
            isBasic: false,
            isLifetime: true,
            planType: 'lifetime',
            subscriptionStatus: 'active',
            plan,
            paddleTransactionId: tx?.id || null,
            paddleCustomerId: tx?.customerId || null,
            paddleSubscriptionId: null
          });
        } else {
          // Abonelik işlemi (tx.subscriptionId dolu): subscriptionStatus, isPro,
          // isBasic, planType, plan alanları YAZILMAZ.
          // Bu alanları yalnızca subscription.* olayları yönetir (deneme durumunun active ile ezilmesi önlenir).
          await updateUserSubscription(uid, email, {
            paddleTransactionId: tx?.id || null,
            paddleCustomerId: tx?.customerId || null
          });
        }
        break;
      }

      case 'subscription.created':
      case 'subscription.activated': {
        const sub = eventData.data;
        if (isBasicEvent(sub)) {
          console.warn('[paddle-webhook] Temel plan olayı yok sayıldı', {
            eventType: eventData.eventType,
            subscriptionId: sub?.id || null,
            priceId: sub?.items?.[0]?.price?.id || sub?.items?.[0]?.priceId || null,
            userId: sub?.customData?.userId || null
          });
          break;
        }
        const email = sub?.customData?.email || sub?.customer?.email;
        const uid = sub?.customData?.userId;
        const plan = sub?.customData?.plan || 'Annual Pro Membership';
        const pid = (sub?.customData?.planId || '').toLowerCase();
        const isLifetime = pid === 'lifetime' || plan.toLowerCase().includes('lifetime');
        const status = sub?.status || 'active';
        const isTrialing = status === 'trialing';
        console.log('[Paddle] subscription.created/activated customer:', sub?.customerId, 'status:', status, 'isTrialing:', isTrialing);
        await updateUserSubscription(
          uid,
          email,
          {
            isPro: true, isBasic: false, isLifetime,
            planType: isLifetime ? 'lifetime' : 'pro',
            subscriptionStatus: status, plan,
            paddleSubscriptionId: sub?.id || null,
            paddleCustomerId: sub?.customerId || null,
            scheduledCancelAt: null,
            ...(isTrialing ? {
              trialStartDate: sub?.currentBillingPeriod?.startsAt || new Date().toISOString(),
              trialEndDate: sub?.currentBillingPeriod?.endsAt || sub?.nextBilledAt || null
            } : {
              trialEndDate: null
            }),
            pastDueSince: null
          },
          { subId: sub?.id, requireMatch: false }
        );
        break;
      }

      case 'subscription.updated': {
        const sub = eventData.data;
        const status = sub?.status;
        console.log('[Paddle] subscription.updated status:', status);

        if (status === 'canceled') {
          await updateUserSubscription(
            sub?.customData?.userId,
            sub?.customData?.email || sub?.customer?.email,
            {
              isPro: false,
              isBasic: false,
              subscriptionStatus: 'canceled',
              paddleSubscriptionId: null,
              scheduledCancelAt: null
            },
            { subId: sub?.id, requireMatch: true }
          );
          break;
        }

        if (isBasicEvent(sub)) {
          console.warn('[paddle-webhook] Temel plan olayı yok sayıldı', {
            eventType: eventData.eventType,
            subscriptionId: sub?.id || null,
            priceId: sub?.items?.[0]?.price?.id || sub?.items?.[0]?.priceId || null,
            userId: sub?.customData?.userId || null
          });
          break;
        }

        const isPro = status === 'active' || status === 'trialing';

        await updateUserSubscription(
          sub?.customData?.userId,
          sub?.customData?.email || sub?.customer?.email,
          {
            isPro,
            isBasic: false,
            planType: 'pro',
            plan: 'Annual Pro Membership',
            subscriptionStatus: status || 'updated',
            paddleSubscriptionId: sub?.id || null,
            // Dönem sonunda iptal planlandıysa (Paddle scheduled_change) tarihi; kaldırıldıysa null
            scheduledCancelAt: sub?.scheduledChange?.action === 'cancel' ? (sub.scheduledChange.effectiveAt || null) : null,
            ...(status === 'active' || status === 'trialing' ? { pastDueSince: null } : {})
          },
          { subId: sub?.id, requireMatch: true }
        );
        break;
      }

      case 'subscription.canceled': {
        const sub = eventData.data;
        console.log('[Paddle] subscription.canceled id:', sub?.id);
        await updateUserSubscription(
          sub?.customData?.userId,
          sub?.customData?.email || sub?.customer?.email,
          { isPro: false, isBasic: false, subscriptionStatus: 'canceled', paddleSubscriptionId: null, scheduledCancelAt: null },
          { subId: sub?.id, requireMatch: true }
        );
        break;
      }

      case 'subscription.past_due': {
        const sub = eventData.data;
        console.warn('[Paddle] subscription.past_due id:', sub?.id);
        await updateUserSubscription(
          sub?.customData?.userId,
          sub?.customData?.email || sub?.customer?.email,
          {
            subscriptionStatus: 'past_due',
            pastDueSince: new Date().toISOString()
          },
          { subId: sub?.id, requireMatch: true }
        );
        break;
      }

      case 'customer.created': {
        const c = eventData.data;
        console.log('[Paddle] customer.created id:', c?.id);
        await upsertCustomer(c?.id, {
          paddleCustomerId: c?.id,
          email: c?.email || null,
          name: c?.name || null,
          createdAt: c?.createdAt || null
        });
        break;
      }

      case 'customer.updated': {
        const c = eventData.data;
        console.log('[Paddle] customer.updated id:', c?.id);
        await upsertCustomer(c?.id, {
          paddleCustomerId: c?.id,
          email: c?.email || null,
          name: c?.name || null
        });
        break;
      }

      default:
        // Safely ignore all other event types.
        // Still return 2xx so Paddle does not keep retrying events we intentionally skip.
        console.log('[Paddle Webhook] Ignored event type:', eventData.eventType);
    }
  } catch (err) {
    console.error('[Paddle Webhook] Handler error for', eventData.eventType, ':', err);
    // Return 500 so Paddle retries - our handler failed but the request was valid
    return res.status(500).json({ error: 'Webhook handler error', details: err.message });
  }

  return res.status(200).json({
    success: true,
    eventType: eventData.eventType,
    eventId: eventData.eventId,
    receivedAt: new Date().toISOString()
  });
}
