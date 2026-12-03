// Google Analytics 4 (GA4) & Google Tag Manager (GTM) E-commerce & Consent Helpers

export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  price: number;
  quantity: number;
}

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
    gtag?: (...args: unknown[]) => void;
  }
}

export function pushToDataLayer(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
}

export function trackEvent(eventName: string, params: Record<string, unknown> = {}) {
  if (typeof window === 'undefined') return;

  // Push to GTM dataLayer
  pushToDataLayer({
    event: eventName,
    ...params,
  });

  // Also call gtag directly if GA4 script is loaded
  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, params);
  }
}

export function trackViewItem(product: {
  id: string;
  name: string;
  category?: string;
  price: number;
}) {
  trackEvent('view_item', {
    currency: 'THB',
    value: product.price,
    ecommerce: {
      currency: 'THB',
      value: product.price,
      items: [
        {
          item_id: product.id,
          item_name: product.name,
          item_category: product.category || 'Bakery',
          price: product.price,
          quantity: 1,
        },
      ],
    },
  });
}

export function trackAddToCart(
  product: { id: string; name: string; category?: string; price: number },
  quantity: number
) {
  const value = product.price * quantity;
  trackEvent('add_to_cart', {
    currency: 'THB',
    value,
    ecommerce: {
      currency: 'THB',
      value,
      items: [
        {
          item_id: product.id,
          item_name: product.name,
          item_category: product.category || 'Bakery',
          price: product.price,
          quantity,
        },
      ],
    },
  });
}

export function trackRemoveFromCart(
  product: { id: string; name: string; category?: string; price: number },
  quantity: number
) {
  const value = product.price * quantity;
  trackEvent('remove_from_cart', {
    currency: 'THB',
    value,
    ecommerce: {
      currency: 'THB',
      value,
      items: [
        {
          item_id: product.id,
          item_name: product.name,
          item_category: product.category || 'Bakery',
          price: product.price,
          quantity,
        },
      ],
    },
  });
}

export function trackBeginCheckout(items: AnalyticsItem[], totalValue: number) {
  trackEvent('begin_checkout', {
    currency: 'THB',
    value: totalValue,
    ecommerce: {
      currency: 'THB',
      value: totalValue,
      items,
    },
  });
}

export function trackPurchase(
  transactionId: string,
  items: AnalyticsItem[],
  totalValue: number,
  shippingFee: number
) {
  trackEvent('purchase', {
    transaction_id: transactionId,
    currency: 'THB',
    value: totalValue,
    shipping: shippingFee,
    ecommerce: {
      transaction_id: transactionId,
      currency: 'THB',
      value: totalValue,
      shipping: shippingFee,
      items,
    },
  });
}
